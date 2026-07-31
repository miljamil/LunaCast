import { NativeModules, NativeEventEmitter, Platform, EmitterSubscription } from 'react-native';

/**
 * TS wrapper around the LunaCast native screen-capture module.
 *
 * Android: LunaCastScreenCapture (Kotlin) — see
 *   android/app/src/main/java/engr/luna/lunacast/ScreenCaptureModule.kt
 *
 * iOS: LunaCastScreenCapture (Swift) — thin shim that presents
 *   RPSystemBroadcastPickerView; the actual capture happens in the
 *   LunaCastBroadcast extension (SampleHandler.swift) which streams via
 *   an App Group + shared WebSocket URL.
 *
 * Native events emitted to JS:
 *   'chunk'   — { kind: 'video'|'audio', base64: string }
 *   'state'   — 'started' | 'stopped' | 'error'
 *   'error'   — { message: string }
 */

type NativeChunkEvent = { kind: 'video' | 'audio'; base64: string };
type NativeStateEvent = 'started' | 'stopped' | 'error';

interface LunaCastScreenCaptureModule {
  start(options: {
    relayUrl: string;
    relayToken: string;
    rtmpsUrl: string;
    streamKey: string;
    includeMic: boolean;
  }): Promise<void>;
  stop(): Promise<void>;
  isSupported(): Promise<boolean>;
}

const native = (NativeModules.LunaCastScreenCapture ?? null) as
  | LunaCastScreenCaptureModule
  | null;

const emitter =
  native !== null
    ? new NativeEventEmitter(NativeModules.LunaCastScreenCapture)
    : null;

export const ScreenCaptureService = {
  isAvailable(): boolean {
    return native !== null;
  },

  platformNote(): string {
    if (Platform.OS === 'android') {
      return 'Android uses MediaProjection + a foreground service (FOREGROUND_SERVICE_MEDIA_PROJECTION).';
    }
    if (Platform.OS === 'ios') {
      return 'iOS uses a ReplayKit Broadcast Upload Extension picked via RPSystemBroadcastPickerView.';
    }
    return 'Screen capture is only supported on Android and iOS.';
  },

  async start(opts: {
    relayUrl: string;
    relayToken: string;
    rtmpsUrl: string;
    streamKey: string;
    includeMic: boolean;
  }): Promise<void> {
    if (!native) throw new Error('LunaCastScreenCapture native module not linked.');
    await native.start(opts);
  },

  async stop(): Promise<void> {
    if (!native) return;
    await native.stop();
  },

  onChunk(cb: (e: NativeChunkEvent) => void): EmitterSubscription | null {
    return emitter?.addListener('chunk', cb) ?? null;
  },

  onState(cb: (e: NativeStateEvent) => void): EmitterSubscription | null {
    return emitter?.addListener('state', cb) ?? null;
  },

  onError(cb: (e: { message: string }) => void): EmitterSubscription | null {
    return emitter?.addListener('error', cb) ?? null;
  },
};
