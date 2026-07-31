# LunaCast Mobile

React Native (TypeScript) client for LunaCast — the OS-level screen broadcast relay.

## Native modules

The screen-capture pipeline is not pure JS. There are two native targets:

| Platform | Path | Role |
| -------- | ---- | ---- |
| Android | [android/app/src/main/java/engr/luna/lunacast/screencast](android/app/src/main/java/engr/luna/lunacast/screencast) | `ScreenCaptureModule.kt` + `ScreenCaptureService.kt` — MediaProjection + `foregroundServiceType="mediaProjection"` FGS |
| iOS | [ios/LunaCastBroadcast](ios/LunaCastBroadcast) | ReplayKit Broadcast Upload Extension (`SampleHandler.swift`) launched via `RPSystemBroadcastPickerView` |

Both surface as a single JS module: [src/services/ScreenCaptureService.ts](src/services/ScreenCaptureService.ts).

## Wiring checklist

### Android
1. Register the package in `MainApplication.kt`:
   ```kotlin
   override fun getPackages(): List<ReactPackage> =
       PackageList(this).packages.apply {
           add(engr.luna.lunacast.screencast.ScreenCastPackage())
       }
   ```
2. Forward the projection consent result from `MainActivity.onActivityResult`:
   ```kotlin
   override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
       super.onActivityResult(requestCode, resultCode, data)
       if (requestCode == ScreenCaptureModule.REQUEST_CAPTURE) {
           reactInstanceManager.currentReactContext
               ?.getNativeModule(ScreenCaptureModule::class.java)
               ?.onProjectionResult(resultCode, data)
       }
   }
   ```
3. Ship the manifest as-is — see [android/app/src/main/AndroidManifest.xml](android/app/src/main/AndroidManifest.xml). The header comment explains every permission.

### iOS
1. Add a new **Broadcast Upload Extension** target named `LunaCastBroadcast` in Xcode.
2. Replace the generated `SampleHandler.swift` with [ios/LunaCastBroadcast/SampleHandler.swift](ios/LunaCastBroadcast/SampleHandler.swift).
3. Point the extension's Info.plist at [ios/LunaCastBroadcast/Info.plist](ios/LunaCastBroadcast/Info.plist).
4. Enable the **App Groups** capability on both targets and add `group.engr.luna.lunacast`.
5. Serialize the `BroadcastConfig` from the dashboard into that App Group's `UserDefaults` before presenting `RPSystemBroadcastPickerView` with `preferredExtension = "engr.luna.LunaCast.Broadcast"`.

## Dev

```bash
npm install
npx pod-install ios   # macOS only
npm run android
npm run ios
```
