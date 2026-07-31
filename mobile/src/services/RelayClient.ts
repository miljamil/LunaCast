import type { BroadcastConfig } from '../types';

/**
 * RelayClient is the JS-side reference implementation of the LunaCast
 * wire protocol (see server/src/ws/ingestServer.ts).
 *
 * NOTE: When the native module streams the encoded chunks directly over its
 * own OkHttp/URLSession WebSocket (recommended for performance), this class
 * is unused at runtime — the native side owns the socket. It is kept for:
 *   - unit-testable protocol logic,
 *   - fallback path when the native module bubbles chunks up to JS,
 *   - developer clarity on the protocol.
 */

const FRAME_VIDEO = 0x01;
const FRAME_AUDIO = 0x02;

export class RelayClient {
  private ws: WebSocket | null = null;
  private ready = false;
  private queue: ArrayBuffer[] = [];

  constructor(private readonly cfg: BroadcastConfig) {}

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const url = `${this.cfg.relayUrl}?token=${encodeURIComponent(this.cfg.relayToken)}`;
      const ws = new WebSocket(url);
      ws.binaryType = 'arraybuffer';
      this.ws = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'HELLO',
            rtmpsUrl: this.cfg.rtmpsUrl,
            streamKey: this.cfg.streamKey,
            codec: 'h264',
            audio: 'aac-adts',
          }),
        );
      };
      ws.onmessage = (ev) => {
        if (typeof ev.data !== 'string') return;
        try {
          const msg = JSON.parse(ev.data) as { type?: string };
          if (msg.type === 'READY') {
            this.ready = true;
            for (const buf of this.queue) ws.send(buf);
            this.queue = [];
            resolve();
          }
        } catch {
          /* ignore */
        }
      };
      ws.onerror = () => reject(new Error('Relay WebSocket error'));
      ws.onclose = () => {
        this.ready = false;
      };
    });
  }

  sendVideo(chunk: ArrayBuffer): void {
    this.sendTagged(FRAME_VIDEO, chunk);
  }

  sendAudio(chunk: ArrayBuffer): void {
    this.sendTagged(FRAME_AUDIO, chunk);
  }

  private sendTagged(tag: number, chunk: ArrayBuffer): void {
    const framed = new Uint8Array(chunk.byteLength + 1);
    framed[0] = tag;
    framed.set(new Uint8Array(chunk), 1);
    const buf = framed.buffer;
    if (!this.ws || this.ws.readyState !== 1 /* OPEN */ || !this.ready) {
      this.queue.push(buf);
      return;
    }
    this.ws.send(buf);
  }

  close(): void {
    try {
      this.ws?.send(JSON.stringify({ type: 'BYE' }));
    } catch {
      /* noop */
    }
    this.ws?.close();
    this.ws = null;
    this.ready = false;
  }
}
