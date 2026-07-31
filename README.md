# LunaCast

**Publisher:** Luna Engr
**Feature:** OS-Level Screen Broadcast Relay (Method 1)

LunaCast lets a user press **Go Live**, switch to any third-party proprietary Wi-Fi camera app (e.g. drone controller, action-cam companion app, IP-camera viewer), and have the phone's screen relayed straight to **Facebook Live** over RTMPS — no re-encoding on the server.

```
 ┌────────────────────┐       WebSocket (TLS)       ┌──────────────────────┐        RTMPS         ┌───────────────┐
 │  LunaCast Mobile   │ ───── H.264 + AAC chunks ─▶ │  LunaCast Relay      │ ── -c:v copy -f flv ▶│  Facebook Live│
 │  (RN + TS)         │                             │  (Node + FFmpeg)     │                       │  live-api...  │
 └────────────────────┘                             └──────────────────────┘                       └───────────────┘
        ▲
        │ MediaProjection (Android FGS)  /  ReplayKit Broadcast Ext. (iOS)
        │
 ┌────────────────────┐
 │ Third-party Wi-Fi  │
 │  camera app        │
 └────────────────────┘
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for the full design.

## Repo layout

| Path | Purpose |
| ---- | ------- |
| [mobile/](mobile/) | React Native (TypeScript) client. Contains the native Android `ScreenCaptureService` (foreground service) and the iOS `LunaCastBroadcast` ReplayKit extension. |
| [server/](server/) | Node.js (TypeScript) ingestion + FFmpeg relay. Accepts WebSocket streams and transmuxes to Facebook RTMPS with `-c:v copy -c:a aac -f flv`. |

## Quick start

### Relay server
```bash
cd server
cp .env.example .env
npm install
npm run dev            # ws://localhost:8080/ingest
```

### Mobile app
```bash
cd mobile
npm install
npx pod-install ios    # macOS only
npm run android        # or: npm run ios
```

Enter your Facebook Live **RTMPS URL** and **Stream Key** in the dashboard, tap **Start Broadcast**, grant the screen-capture prompt, then switch to your camera app. LunaCast keeps capturing via the foreground service / broadcast extension.
