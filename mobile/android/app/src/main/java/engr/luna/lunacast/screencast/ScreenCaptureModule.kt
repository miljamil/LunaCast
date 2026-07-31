package engr.luna.lunacast.screencast

import android.app.Activity
import android.app.PendingIntent
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.media.projection.MediaProjectionManager
import android.os.Build
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule

/**
 * React Native bridge for LunaCast's Android screen capture pipeline.
 *
 * Flow:
 *   1. JS calls start({ relayUrl, relayToken, rtmpsUrl, streamKey, includeMic }).
 *   2. We ask MediaProjectionManager for a consent Intent and launch it on
 *      the current Activity.
 *   3. On RESULT_OK we hand the resultCode + data Intent to
 *      [ScreenCaptureService] via an explicit `startForegroundService()` call.
 *      The service then owns the MediaProjection token — it survives when
 *      the user backgrounds LunaCast to open their Wi-Fi camera app.
 *   4. The service opens a WebSocket to the LunaCast relay and emits
 *      state / chunk / error events back to JS via DeviceEventEmitter.
 *
 * IMPORTANT: The Activity result plumbing is intentionally minimal here —
 * hook this into your Activity's onActivityResult / ActivityResultLauncher in
 * MainActivity. See TODO markers.
 */
class ScreenCaptureModule(private val reactCtx: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactCtx) {

    override fun getName(): String = "LunaCastScreenCapture"

    private var pendingStart: Promise? = null
    private var pendingArgs: ReadableMap? = null

    @ReactMethod
    fun isSupported(promise: Promise) {
        // MediaProjection is available since API 21; foregroundServiceType=mediaProjection
        // is enforced on Android 14+. We only officially support API 26+.
        promise.resolve(Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
    }

    @ReactMethod
    fun start(options: ReadableMap, promise: Promise) {
        val activity = currentActivity
        if (activity == null) {
            promise.reject("no_activity", "No foreground activity to host the capture consent dialog.")
            return
        }
        pendingStart = promise
        pendingArgs = options

        val mpm = reactCtx.getSystemService(Context.MEDIA_PROJECTION_SERVICE)
                as MediaProjectionManager
        val intent = mpm.createScreenCaptureIntent()
        try {
            // The Activity must forward its result to onProjectionResult() below.
            activity.startActivityForResult(intent, REQUEST_CAPTURE)
        } catch (e: ActivityNotFoundException) {
            pendingStart = null
            pendingArgs = null
            promise.reject("no_projection_ui", "Device has no MediaProjection UI.", e)
        }
    }

    /** Wire this from MainActivity.onActivityResult. */
    fun onProjectionResult(resultCode: Int, data: Intent?) {
        val promise = pendingStart ?: return
        val args = pendingArgs
        pendingStart = null
        pendingArgs = null

        if (resultCode != Activity.RESULT_OK || data == null || args == null) {
            promise.reject("user_cancelled", "MediaProjection consent was denied.")
            emitState("error")
            return
        }

        val svc = Intent(reactCtx, ScreenCaptureService::class.java).apply {
            action = ScreenCaptureService.ACTION_START
            putExtra(ScreenCaptureService.EXTRA_RESULT_CODE, resultCode)
            putExtra(ScreenCaptureService.EXTRA_RESULT_DATA, data)
            putExtra(ScreenCaptureService.EXTRA_RELAY_URL, args.getString("relayUrl"))
            putExtra(ScreenCaptureService.EXTRA_RELAY_TOKEN, args.getString("relayToken"))
            putExtra(ScreenCaptureService.EXTRA_RTMPS_URL, args.getString("rtmpsUrl"))
            putExtra(ScreenCaptureService.EXTRA_STREAM_KEY, args.getString("streamKey"))
            putExtra(ScreenCaptureService.EXTRA_INCLUDE_MIC, args.getBoolean("includeMic"))
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            reactCtx.startForegroundService(svc)
        } else {
            reactCtx.startService(svc)
        }
        promise.resolve(null)
    }

    @ReactMethod
    fun stop(promise: Promise) {
        val svc = Intent(reactCtx, ScreenCaptureService::class.java).apply {
            action = ScreenCaptureService.ACTION_STOP
        }
        reactCtx.startService(svc)
        promise.resolve(null)
    }

    // React Native NativeEventEmitter requires these no-op methods on Android.
    @ReactMethod fun addListener(eventName: String) { /* no-op */ }
    @ReactMethod fun removeListeners(count: Int) { /* no-op */ }

    fun emitState(state: String) {
        reactCtx
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit("state", state)
    }

    fun emitError(message: String) {
        val payload = Arguments.createMap().apply { putString("message", message) }
        reactCtx
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit("error", payload)
    }

    companion object {
        const val REQUEST_CAPTURE = 4711

        /** Used by ScreenCaptureService to send chunks back to JS if the socket lives in JS. */
        @JvmStatic
        fun emitChunk(ctx: ReactApplicationContext, kind: String, base64: String) {
            val payload = Arguments.createMap().apply {
                putString("kind", kind)
                putString("base64", base64)
            }
            ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("chunk", payload)
        }

        /** Kept for parity with iOS — no-op on Android. */
        @Suppress("UNUSED_PARAMETER")
        fun pendingIntentFor(ctx: Context, intent: Intent): PendingIntent =
            PendingIntent.getActivity(
                ctx, 0, intent,
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
            )
    }
}
