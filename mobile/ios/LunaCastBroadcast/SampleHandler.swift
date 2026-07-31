import ReplayKit
import Foundation

/**
 LunaCast — ReplayKit Broadcast Upload Extension entry point.

 Lifecycle (managed by iOS, not by LunaCast):
   * `broadcastStarted(withSetupInfo:)` is called when the user picks LunaCast
     from `RPSystemBroadcastPickerView` and taps "Start Broadcast".
   * `processSampleBuffer(_:with:)` is invoked for every video / audio frame
     the OS captures — this fires even when the user is inside a proprietary
     Wi-Fi camera app, because the extension runs in its own process.
   * `broadcastPaused()`, `broadcastResumed()`, `broadcastFinished()` are
     called for user-driven state changes.

 We keep this file focused on the wiring — the actual VideoToolbox H.264
 encoder and WebSocket sender belong in dedicated Swift files
 (`H264Encoder.swift`, `RelayUplink.swift`) to keep the extension small
 (Apple caps extension memory at ~50 MB).

 App Group is used to receive the relay URL, token, RTMPS URL and stream key
 that the user typed into the main LunaCast dashboard.
 */
class SampleHandler: RPBroadcastSampleHandler {

    private static let appGroupID = "group.engr.luna.lunacast"
    private static let configKey = "engr.luna.lunacast.broadcastConfig"

    private var uplink: RelayUplink?

    override func broadcastStarted(withSetupInfo setupInfo: [String: NSObject]?) {
        guard let cfg = loadConfig() else {
            finishBroadcastWithError(makeError("Missing broadcast configuration. Open LunaCast and enter your Facebook Live details."))
            return
        }
        do {
            uplink = try RelayUplink(config: cfg)
            try uplink?.start()
        } catch {
            finishBroadcastWithError(error)
        }
    }

    override func processSampleBuffer(_ sampleBuffer: CMSampleBuffer, with sampleBufferType: RPSampleBufferType) {
        switch sampleBufferType {
        case .video:
            uplink?.enqueueVideo(sampleBuffer)
        case .audioMic, .audioApp:
            uplink?.enqueueAudio(sampleBuffer, isMic: sampleBufferType == .audioMic)
        @unknown default:
            break
        }
    }

    override func broadcastPaused()   { uplink?.pause() }
    override func broadcastResumed()  { uplink?.resume() }
    override func broadcastFinished() { uplink?.stop() }

    // MARK: - Helpers

    private func loadConfig() -> BroadcastConfig? {
        guard let defaults = UserDefaults(suiteName: Self.appGroupID),
              let data = defaults.data(forKey: Self.configKey),
              let cfg = try? JSONDecoder().decode(BroadcastConfig.self, from: data)
        else { return nil }
        return cfg
    }

    private func makeError(_ message: String) -> NSError {
        NSError(
            domain: "engr.luna.lunacast.broadcast",
            code: -1,
            userInfo: [NSLocalizedDescriptionKey: message]
        )
    }
}

/// Configuration shared from the LunaCast main app via the App Group.
struct BroadcastConfig: Codable {
    let relayUrl: String
    let relayToken: String
    let rtmpsUrl: String
    let streamKey: String
    let includeMic: Bool
}

/**
 Skeleton uplink that owns a `URLSessionWebSocketTask` and pipes encoded
 H.264 (Annex-B) + AAC/ADTS chunks framed with a 1-byte tag (see
 `server/src/ws/ingestServer.ts`).

 The VideoToolbox encoder + AudioConverter for AAC are intentionally stubbed
 to keep this file focused; wire them in when moving from scaffold to prod.
 */
final class RelayUplink {
    private let config: BroadcastConfig
    private var task: URLSessionWebSocketTask?

    init(config: BroadcastConfig) throws {
        self.config = config
    }

    func start() throws {
        guard var comps = URLComponents(string: config.relayUrl) else {
            throw NSError(domain: "engr.luna.lunacast.broadcast", code: -2,
                          userInfo: [NSLocalizedDescriptionKey: "Invalid relay URL"])
        }
        var items = comps.queryItems ?? []
        items.append(URLQueryItem(name: "token", value: config.relayToken))
        comps.queryItems = items
        guard let url = comps.url else { throw NSError(domain: "engr.luna.lunacast.broadcast", code: -3, userInfo: nil) }

        let session = URLSession(configuration: .default)
        let ws = session.webSocketTask(with: url)
        self.task = ws
        ws.resume()

        // HELLO envelope, matching the wire protocol in server/src/ws/ingestServer.ts.
        let hello: [String: Any] = [
            "type": "HELLO",
            "rtmpsUrl": config.rtmpsUrl,
            "streamKey": config.streamKey,
            "codec": "h264",
            "audio": "aac-adts",
        ]
        let data = try JSONSerialization.data(withJSONObject: hello, options: [])
        ws.send(.string(String(decoding: data, as: UTF8.self))) { _ in }
    }

    func enqueueVideo(_ sampleBuffer: CMSampleBuffer) {
        // TODO: run through VideoToolbox H.264 encoder, then send framed Annex-B:
        // task?.send(.data(Data([0x01]) + annexBChunk)) { _ in }
    }

    func enqueueAudio(_ sampleBuffer: CMSampleBuffer, isMic: Bool) {
        // TODO: AAC-encode and send framed ADTS:
        // task?.send(.data(Data([0x02]) + adtsChunk)) { _ in }
    }

    func pause()  { /* keep the socket, stop pushing */ }
    func resume() { /* resume pushing */ }
    func stop() {
        task?.cancel(with: .goingAway, reason: nil)
        task = nil
    }
}
