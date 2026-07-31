import { FFmpegRelay } from './FFmpegRelay';

/**
 * Tracks live sessions so we can cap concurrency and expose a /health endpoint.
 */
class SessionRegistry {
  private sessions = new Map<string, FFmpegRelay>();

  add(id: string, relay: FFmpegRelay): void {
    this.sessions.set(id, relay);
  }

  remove(id: string): void {
    this.sessions.delete(id);
  }

  get size(): number {
    return this.sessions.size;
  }

  ids(): string[] {
    return [...this.sessions.keys()];
  }
}

export const sessionRegistry = new SessionRegistry();
