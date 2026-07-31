# LunaCast Relay

Node.js + TypeScript ingestion server. Accepts a WebSocket stream from the LunaCast mobile app and pipes it into an FFmpeg process that transmuxes (no re-encode) to Facebook Live over RTMPS.

## Run

```bash
cp .env.example .env    # set INGEST_TOKEN
npm install
npm run dev
```

Health probe: `GET http://localhost:8080/health`
Ingest endpoint: `ws://localhost:8080/ingest?token=<INGEST_TOKEN>`

## Requires

- Node.js ≥ 20
- FFmpeg on `$PATH` (or set `FFMPEG_PATH`)

## Docker

```bash
docker build -t lunacast/relay .
docker run --rm -p 8080:8080 --env-file .env lunacast/relay
```

## Protocol

See [../ARCHITECTURE.md §3](../ARCHITECTURE.md) and the doc comment at the top of [src/ws/ingestServer.ts](src/ws/ingestServer.ts).
