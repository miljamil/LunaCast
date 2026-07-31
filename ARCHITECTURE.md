# LunaCast — Architecture

> **Feature focus:** *OS-Level Screen Broadcast Relay* (Method 1).
> Capture the phone's screen while LunaCast is backgrounded, forward encoded chunks to a relay, and let the relay push RTMPS to Facebook Live **without re-encoding**.

---

## 1. High-level flow

1. User opens LunaCast, pastes their Facebook Live **RTMPS URL** (`rtmps://live-api-s.facebook.com:443/rtmp/`) and **Stream Key**, taps **Start Broadcast**.
2. The mobile client requests OS-level screen capture:
   - **Android:** `MediaProjectionManager.createScreenCaptureIntent()` → user consent → a **foreground service** (`FOREGROUND_SERVICE_MEDIA_PROJECTION`) starts capturing via `VirtualDisplay` + `MediaCodec` (H.264) + `MediaRecorder`/`AudioRecord` (AAC).
   - **iOS:** `RPSystemBroadcastPickerView` → user picks the LunaCast **Broadcast Upload Extension** → extension's `SampleHandler` receives `CMSampleBuffer` (video) + audio buffers system-wide.
3. Encoded H.264 NAL units and AAC frames are packetized and pushed over a **secure WebSocket** (`wss://…/ingest?token=…`) to the LunaCast relay.
4. The relay spawns a per-session **FFmpeg** child process:
   ```
   ffmpeg -f h264 -i pipe:0 \
          -f aac  -i pipe:3 \
          -map 0:v -map 1:a \
          -c:v copy -c:a aac -ar 44100 -b:a 128k \
          -f flv "rtmps://live-api-s.facebook.com:443/rtmp/<STREAM_KEY>"
   ```
   Video is stream-copied (no CPU-heavy re-encode). Audio is AAC-repackaged for Facebook's flv/RTMPS requirements.
5. Facebook Live receives the RTMPS feed. User switches back to LunaCast to **Stop Broadcast**, which tears down the FGS/extension and the FFmpeg process.

---

## 2. Mobile client (React Native + TypeScript)

### 2.1 Modules

| Module | Responsibility |
| ------ | -------------- |
| `src/screens/DashboardScreen.tsx` | UI: RTMPS URL + Stream Key entry, live status, Start/Stop. |
| `src/services/PermissionsService.ts` | Runtime permissions (mic, notifications on Android 13+, camera-free flow). |
| `src/services/ScreenCaptureService.ts` | TS wrapper over the native module — `startCapture()`, `stopCapture()`, event stream. |
| `src/services/RelayClient.ts` | Opens the `wss://` connection, framed binary protocol, retry/backoff. |
| `src/state/useBroadcastStore.ts` | Zustand store: session state machine (`idle → requesting → live → error`). |
| Native Android (`ScreenCaptureModule.kt` + `ScreenCaptureService.kt`) | MediaProjection consent + **foreground service** capture loop. |
| Native iOS (`LunaCastBroadcast/SampleHandler.swift`) | ReplayKit **Broadcast Upload Extension** — the only iOS API that captures the screen *system-wide*, i.e. after the user leaves LunaCast. |

### 2.2 Android — background capture

The Android side runs a **`foregroundServiceType="mediaProjection"`** service so the OS keeps the capture alive after the user backgrounds LunaCast to open their camera app.

Key manifest entries (see [mobile/android/app/src/main/AndroidManifest.xml](mobile/android/app/src/main/AndroidManifest.xml)):

- `FOREGROUND_SERVICE` + `FOREGROUND_SERVICE_MEDIA_PROJECTION` (required on Android 14+ / API 34).
- `POST_NOTIFICATIONS` (Android 13+ — the ongoing notification is mandatory for FGS).
- `RECORD_AUDIO` (only if the user opts into device audio capture via `MediaProjection`'s `AudioPlaybackCaptureConfiguration`).
- `INTERNET`.
- The `<service …>` declaration with `android:foregroundServiceType="mediaProjection"`.

Runtime, the JS layer calls `ScreenCaptureModule.start(rtmpsUrl, streamKey)` → the module fires `createScreenCaptureIntent()`, and once granted, `startForegroundService(...)` binds the `MediaProjection` and streams encoded frames back over a `DeviceEventEmitter`.

### 2.3 iOS — background capture

iOS does **not** allow an app to keep capturing the screen once it's backgrounded. The only supported path is a **Broadcast Upload Extension** using ReplayKit:

- The main app presents `RPSystemBroadcastPickerView` with `preferredExtension = "engr.luna.LunaCast.Broadcast"`.
- The user picks LunaCast and taps **Start Broadcast**. iOS then runs `LunaCastBroadcast.appex` *outside* the main app's lifecycle, so it survives when the user opens their camera app.
- `SampleHandler.processSampleBuffer(_: with:)` receives H.264-encodable frames + audio, which the extension forwards to the relay through a shared **App Group** container (queue file + `URLSessionWebSocketTask`).

`Info.plist` bits:
- `NSCameraUsageDescription` (some camera apps request it before showing preview).
- `NSMicrophoneUsageDescription` (for mic mixing).
- `UIBackgroundModes` → `audio` (keeps the WebSocket alive while the extension pushes audio) + `voip` **not** required — do not add unless justified.
- `RPBroadcastProcessMode` on the extension's plist (see [mobile/ios/LunaCastBroadcast/Info.plist](mobile/ios/LunaCastBroadcast/Info.plist)).

---

## 3. Relay server (Node.js + TypeScript)

### 3.1 Layout
```
server/
├── src/
│   ├── index.ts            # bootstraps HTTP + WS
│   ├── config.ts           # env-loaded, typed config
│   ├── logger.ts           # pino
│   ├── auth/tokenAuth.ts   # bearer-token gate for /ingest
│   ├── ws/ingestServer.ts  # ws upgrade + per-conn Session
│   ├── relay/FFmpegRelay.ts # spawns ffmpeg per session
│   └── relay/SessionRegistry.ts
```

### 3.2 Session lifecycle

```
Client                    Relay                        FFmpeg                   Facebook
  │  wss://…/ingest?token=… │                             │                         │
  │─── HELLO {rtmpsUrl,key,codec:h264} ─▶                 │                         │
  │                         │─── spawn ffmpeg ──────────▶ │                         │
  │                         │                             │──── RTMPS handshake ──▶ │
  │◀── READY ───────────────│                             │                         │
  │─── binary chunk (video) ▶ pipe:0 ────────────────────▶│───── FLV / RTMPS ─────▶ │
  │─── binary chunk (audio) ▶ pipe:3 ────────────────────▶│                         │
  │           …                                           │                         │
  │─── BYE ────────────────▶│─── SIGTERM ff ────────────▶│                         │
```

### 3.3 FFmpeg invocation

The relay does **not** re-encode video. It only remuxes:

```
ffmpeg -hide_banner -loglevel warning \
       -f h264 -i pipe:0 \
       -f adts -i pipe:3 \
       -map 0:v -map 1:a \
       -c:v copy -c:a aac \
       -f flv <rtmps-url>/<stream-key>
```

- `-c:v copy` — zero-CPU transmux; the mobile encoder already produced Facebook-compatible H.264 (baseline/main, ≤ 4 Mb/s, keyframe every 2 s).
- `-c:a aac` — re-mux/normalize to 44.1 kHz 128 kb/s AAC which Facebook expects.
- `-f flv` — FLV container over RTMPS.

Two extra pipes (`pipe:3`) are wired via `stdio: ['pipe', 'pipe', 'pipe', 'pipe']` so the audio track is a separate stream — this avoids interleaving concerns on the mobile side.

### 3.4 Security

- **Bearer token** on the WebSocket upgrade (`Authorization: Bearer …` or `?token=`).
- The relay **never logs** the stream key; it's redacted at the boundary.
- TLS termination in front (nginx/Caddy) — the server binds `0.0.0.0:8080` and is intended to sit behind a proxy.
- No shell interpolation: `spawn('ffmpeg', argv, …)` with an array, so a malicious stream key can't inject flags (the key is only embedded in the RTMPS URL, which itself is validated against `^rtmps://[^ ]+$`).

---

## 4. Non-goals (for this scaffold)

- Multi-viewer preview / thumbnails.
- Adaptive bitrate on the relay (would require re-encode).
- Persisted analytics — a stub logger is provided but no DB.
- Real Facebook OAuth — the user pastes the URL + key manually, matching Method 1.
