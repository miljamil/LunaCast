export type BroadcastPhase =
  | 'idle'
  | 'requesting-permission'
  | 'connecting'
  | 'live'
  | 'stopping'
  | 'error';

export interface BroadcastConfig {
  /** e.g. rtmps://live-api-s.facebook.com:443/rtmp/ */
  rtmpsUrl: string;
  streamKey: string;
  /** wss://relay.example.com/ingest */
  relayUrl: string;
  /** Bearer token for the relay's /ingest endpoint. */
  relayToken: string;
}

export interface StreamChunk {
  kind: 'video' | 'audio';
  data: ArrayBuffer;
}
