import type { IncomingMessage } from 'node:http';
import { config } from '../config';

/**
 * Extracts a bearer token from either the `Authorization` header
 * or the `?token=` query parameter on the WebSocket upgrade request.
 */
export function extractToken(req: IncomingMessage): string | null {
  const auth = req.headers['authorization'];
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    return auth.slice('Bearer '.length).trim();
  }
  const url = new URL(req.url ?? '/', 'http://localhost');
  const q = url.searchParams.get('token');
  return q && q.length > 0 ? q : null;
}

/** Constant-time-ish comparison. Node's timingSafeEqual requires equal lengths. */
export function isValidToken(token: string | null): boolean {
  if (!token) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(config.INGEST_TOKEN);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
