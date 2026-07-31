import { spawn, ChildProcessWithoutNullStreams, ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { Writable } from 'node:stream';
import { config } from '../config';
import { logger } from '../logger';

/**
 * Represents a single live broadcast session.
 *
 * The relay does NOT re-encode the video. The mobile app is expected to send
 * Annex-B H.264 that is already Facebook-compatible (baseline/main, ≤ 4 Mbps,
 * keyframe every 2 s). Audio arrives as ADTS AAC on a second pipe.
 *
 * FFmpeg is invoked with:
 *   -f h264 -i pipe:0    ← video track (H.264 Annex-B)
 *   -f adts -i pipe:3    ← audio track (ADTS AAC)
 *   -map 0:v -map 1:a
 *   -c:v copy -c:a aac   ← video is stream-copied; audio is remuxed to match FB's expectations
 *   -f flv <rtmpsUrl/streamKey>
 */
export interface FFmpegRelayOptions {
  rtmpsUrl: string;
  streamKey: string;
  sessionId: string;
}

export class FFmpegRelay extends EventEmitter {
  private proc: ChildProcessWithoutNullStreams | ChildProcess | null = null;
  private closed = false;

  constructor(private readonly opts: FFmpegRelayOptions) {
    super();
  }

  /** Facebook's ingest URL is `rtmps://…/rtmp/`. We append the stream key. */
  private buildTarget(): string {
    const base = this.opts.rtmpsUrl.replace(/\/+$/, '');
    return `${base}/${this.opts.streamKey}`;
  }

  start(): void {
    if (this.proc) throw new Error('FFmpegRelay already started');

    const target = this.buildTarget();

    const args = [
      '-hide_banner',
      '-loglevel', 'warning',
      // --- video input (stdin, pipe:0) ---
      '-f', 'h264',
      '-i', 'pipe:0',
      // --- audio input (fd 3, pipe:3) ---
      '-f', 'adts',
      '-i', 'pipe:3',
      // --- mapping ---
      '-map', '0:v:0',
      '-map', '1:a:0',
      // --- codec settings: NO re-encode on video ---
      '-c:v', 'copy',
      '-c:a', 'aac',
      '-ar', '44100',
      '-b:a', '128k',
      // --- output ---
      '-f', 'flv',
      target,
    ];

    logger.info(
      { sessionId: this.opts.sessionId, ffmpeg: config.FFMPEG_PATH },
      'spawning ffmpeg relay',
    );

    // stdio layout:
    //   0 = stdin  (video pipe)
    //   1 = stdout (captured for logs)
    //   2 = stderr (captured for logs)
    //   3 = extra pipe (audio pipe)
    this.proc = spawn(config.FFMPEG_PATH, args, {
      stdio: ['pipe', 'pipe', 'pipe', 'pipe'],
    });

    this.proc.stdout?.on('data', (b: Buffer) => {
      logger.debug({ sessionId: this.opts.sessionId, msg: b.toString().trim() }, 'ffmpeg stdout');
    });
    this.proc.stderr?.on('data', (b: Buffer) => {
      // ffmpeg prints progress + warnings on stderr, keep it at debug.
      logger.debug({ sessionId: this.opts.sessionId, msg: b.toString().trim() }, 'ffmpeg stderr');
    });

    this.proc.on('error', (err) => {
      logger.error({ err, sessionId: this.opts.sessionId }, 'ffmpeg process error');
      this.emit('error', err);
    });

    this.proc.on('close', (code, signal) => {
      this.closed = true;
      logger.info(
        { sessionId: this.opts.sessionId, code, signal },
        'ffmpeg exited',
      );
      this.emit('close', code, signal);
    });
  }

  /** Push a video chunk (H.264 Annex-B) to stdin. */
  writeVideo(chunk: Buffer): boolean {
    if (!this.proc || this.closed) return false;
    const stdin = this.proc.stdin as Writable | null;
    if (!stdin || stdin.destroyed) return false;
    return stdin.write(chunk);
  }

  /** Push an audio chunk (ADTS AAC) to fd 3. */
  writeAudio(chunk: Buffer): boolean {
    if (!this.proc || this.closed) return false;
    const audio = this.proc.stdio[3] as Writable | undefined;
    if (!audio || audio.destroyed) return false;
    return audio.write(chunk);
  }

  stop(): void {
    if (!this.proc || this.closed) return;
    logger.info({ sessionId: this.opts.sessionId }, 'stopping ffmpeg relay');
    try {
      (this.proc.stdin as Writable | null)?.end();
      (this.proc.stdio[3] as Writable | undefined)?.end();
    } catch {
      /* ignore */
    }
    // Give ffmpeg a moment to flush FLV trailer, then SIGTERM.
    const p = this.proc;
    setTimeout(() => {
      if (!this.closed) p.kill('SIGTERM');
    }, 500);
    setTimeout(() => {
      if (!this.closed) p.kill('SIGKILL');
    }, 3000);
  }
}
