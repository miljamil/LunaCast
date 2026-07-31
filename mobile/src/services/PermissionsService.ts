import { Platform, PermissionsAndroid, Permission } from 'react-native';

/**
 * Runtime permission handling.
 *
 * Android:
 *   - RECORD_AUDIO — only needed if the user opts into mic mixing.
 *   - POST_NOTIFICATIONS (API 33+) — required so the mediaProjection foreground
 *     service can display its persistent notification. Without it the FGS
 *     cannot start on Android 14+.
 *
 * The MediaProjection consent itself is NOT a runtime permission — it's a
 * `createScreenCaptureIntent()` dialog that must be triggered from the native
 * module (see ScreenCaptureModule.kt).
 *
 * iOS:
 *   - Screen capture is granted via the ReplayKit system picker
 *     (RPSystemBroadcastPickerView). There is no runtime API to request it.
 *   - Microphone permission is asked by the Broadcast Upload Extension the
 *     first time it starts, using the NSMicrophoneUsageDescription from
 *     the extension's Info.plist.
 */
export const PermissionsService = {
  async ensureAndroidPermissions(includeMic: boolean): Promise<boolean> {
    if (Platform.OS !== 'android') return true;

    const wanted: Permission[] = [];
    if (Platform.Version >= 33) {
      wanted.push(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    }
    if (includeMic) {
      wanted.push(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    }
    if (wanted.length === 0) return true;

    const result = await PermissionsAndroid.requestMultiple(wanted);
    return wanted.every(
      (p) => result[p] === PermissionsAndroid.RESULTS.GRANTED,
    );
  },
};
