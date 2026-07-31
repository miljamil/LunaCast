import { WebSocketServer, WebSocket, RawData } from 'ws';
import { randomUUID } from 'node:crypto';
import type { Server as HttpServer, IncomingMessage } from 'node:http';
import { z } from 'zod';
import { config } from '../config';
import { logger } from '../logger';
import { extractToken, isValidToken } from '../auth/tokenAuth';
import { FFmpegRelay } from '../relay/FFmpegRelay';
import { sessionRegistry } from '../relay/SessionRegistry';

/**
 * Wire protocol
 * -------------
 * The first message from the client MUST be a UTF-8 JSON envelope:
 *
 *   { "type": "HELLO", "rtmpsUrl": "rtmps://live-api-s.facebook.com:443/rtmp/",
 *     "streamKey": "FB-xxxxx-...", "codec": "h264", "audio": "aac-adts" }
 *
 * The server replies with:
 *
 *   { "type": "READY", "sessionId": "..." }
 *
 * Subsequent messages are BINARY frames, tagged by a single leading byte:
 *
 *   0x01 <video-chunk...>   (H.264 Annex-B)
 *   0x02 <audio-chunk...>   (ADTS AAC)
 *
 * The client sends `{ "type": "BYE" }` (or just closes the socket) to stop.
 */

const HelloSchema = z.object({
  type: z.literal('HELLO'),
  rtmpsUrl: z
    .string()
    .regex(/^rtmps:\/\/[^\s]+$/i, 'rtmpsUrl must be an rtmps:// URL'),
  streamKey: z.string().min(4).max(512),
  codec: z.literal('h264'),
  audio: z.literal('aac-adts'),
});
type Hello = z.infer<typeof HelloSchema>;

const FRAME_VIDEO = 0x01;
const FRAME_AUDIO = 0x02;

export function attachIngestServer(httpServer: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== '/ingest') {
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
      socket.destroy();
      return;
    }
    if (!isValidToken(extractToken(req))) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }
    if (sessionRegistry.size >= config.MAX_SESSIONS) {
      socket.write('HTTP/1.1 503 Service Unavailable\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    handleConnection(ws, req).catch((err) => {
      logger.error({ err }, 'ingest connection crashed');
      try {
        ws.close(1011, 'internal error');
      } catch {
        /* noop */
      }
    });
  });

  return wss;
}

async function handleConnection(ws: WebSocket, req: IncomingMessage): Promise<void> {
  const sessionId = randomUUID();
  const remote = `${req.socket.remoteAddress}:${req.socket.remotePort}`;
  logger.info({ sessionId, remote }, 'ingest connection open');

  let relay: FFmpegRelay | null = null;
  let helloReceived = false;

  const cleanup = (reason: string): void => {
    logger.info({ sessionId, reason }, 'closing session');
    if (relay) {
      relay.stop();
      sessionRegistry.remove(sessionId);
      relay = null;
    }
  };

  ws.on('message', (data: RawData, isBinary: boolean) => {
    if (!helloReceived) {
      // First message MUST be the JSON HELLO frame.
      if (isBinary) {
        ws.close(1008, 'expected HELLO first');
        return;
      }
      let hello: Hello;
      try {
        const parsed = JSON.parse(data.toString('utf8'));
        hello = HelloSchema.parse(parsed);
      } catch (err) {
        logger.warn({ sessionId, err }, 'invalid HELLO payload');
        ws.close(1008, 'invalid HELLO');
        return;
      }

      helloReceived = true;
      relay = new FFmpegRelay({
        sessionId,
        rtmpsUrl: hello.rtmpsUrl,
        streamKey: hello.streamKey,
      });
      relay.on('close', () => cleanup('ffmpeg closed'));
      relay.on('error', () => cleanup('ffmpeg error'));
      try {
        relay.start();
        sessionRegistry.add(sessionId, relay);
        ws.send(JSON.stringify({ type: 'READY', sessionId }));
      } catch (err) {
        logger.error({ err, sessionId }, 'failed to start ffmpeg');
        ws.close(1011, 'ffmpeg boot failed');
      }
      return;
    }

    // Post-HELLO: expect binary frames tagged by a leading byte.
    if (!isBinary || !relay) {
      // Allow a textual BYE for graceful shutdown.
      if (!isBinary) {
        try {
          const msg = JSON.parse(data.toString('utf8')) as { type?: string };
          if (msg.type === 'BYE') {
            ws.close(1000, 'bye');
            return;
          }
        } catch {
          /* ignore */
        }
      }
      return;
    }

    const buf = toBuffer(data);
    if (buf.length < 2) return;
    const tag = buf[0];
    const payload = buf.subarray(1);
    if (tag === FRAME_VIDEO) {
      relay.writeVideo(payload);
    } else if (tag === FRAME_AUDIO) {
      relay.writeAudio(payload);
    } else {
      logger.debug({ sessionId, tag }, 'unknown frame tag');
    }
  });

  ws.on('close', (code, reason) => {
    logger.info({ sessionId, code, reason: reason.toString() }, 'ws closed');
    cleanup('ws closed');
  });
  ws.on('error', (err) => {
    logger.warn({ sessionId, err }, 'ws error');
    cleanup('ws error');
  });
}

function toBuffer(data: RawData): Buffer {
  if (Buffer.isBuffer(data)) return data;
  if (Array.isArray(data)) return Buffer.concat(data);
  return Buffer.from(data as ArrayBuffer);
}
