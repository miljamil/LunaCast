package engr.luna.lunacast.screencast

import android.app.*
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.util.DisplayMetrics
import android.view.WindowManager
import androidx.core.app.NotificationCompat
import engr.luna.lunacast.R

/**
 * Foreground service that owns the [MediaProjection] token for the
 * duration of a broadcast.
 *
 * Why a foreground service?
 * -------------------------
 * Once the user backgrounds LunaCast to open their proprietary Wi-Fi camera
 * app, only an FGS of type `mediaProjection` is allowed to keep capturing
 * the screen. Android 14 (API 34) strictly requires the matching
 * FOREGROUND_SERVICE_MEDIA_PROJECTION permission and the correct
 * `foregroundServiceType` in the manifest.
 *
 * What this service does:
 *   1. Rebuilds MediaProjection from the resultCode/data captured by
 *      [ScreenCaptureModule].
 *   2. Configures a hardware H.264 MediaCodec encoder in surface-input mode.
 *   3. Routes the framebuffer into the encoder via a VirtualDisplay.
 *   4. Drains encoded Annex-B chunks from the codec and hands them to the
 *      relay socket (either a native OkHttp WebSocket, or bubbled to JS via
 *      [ScreenCaptureModule.emitChunk]).
 *
 * Only the plumbing is provided here — the drain loop and WebSocket wiring
 * are TODOs so the shape stays reviewable. Fill in for production.
 */
class ScreenCaptureService : Service() {

    private var projection: MediaProjection? = null
    private var virtualDisplay: VirtualDisplay? = null
    private var encoder: MediaCodec? = null
    private var wakeLock: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> handleStart(intent)
            ACTION_STOP -> {
                stopCapture()
                stopSelf()
            }
        }
        return START_NOT_STICKY
    }

    private fun handleStart(intent: Intent) {
        startAsForeground()

        val resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, Activity.RESULT_CANCELED)
        val data: Intent? = intent.getParcelableExtra(EXTRA_RESULT_DATA)
        if (resultCode != Activity.RESULT_OK || data == null) {
            stopSelf()
            return
        }

        val mpm = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        projection = mpm.getMediaProjection(resultCode, data)

        setupEncoderAndVirtualDisplay()

        // TODO: open OkHttp WebSocket to intent's EXTRA_RELAY_URL with EXTRA_RELAY_TOKEN,
        // send the JSON HELLO envelope with rtmpsUrl + streamKey, then drain the encoder
        // output buffers in a background thread and ws.send(tag || nal).
        // See ARCHITECTURE.md §3.
    }

    private fun startAsForeground() {
        val channelId = ensureNotificationChannel()
        val notif = NotificationCompat.Builder(this, channelId)
            .setContentTitle("LunaCast is live")
            .setContentText("Broadcasting your screen to Facebook Live.")
            .setSmallIcon(R.mipmap.ic_launcher)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE /* 34 */) {
            // Android 14 requires the explicit foreground service type at start.
            startForeground(
                NOTIF_ID,
                notif,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION,
            )
        } else {
            startForeground(NOTIF_ID, notif)
        }

        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "LunaCast:capture").apply {
            setReferenceCounted(false)
            acquire(30L * 60L * 1000L)
        }
    }

    private fun ensureNotificationChannel(): String {
        val id = "lunacast_capture"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(NotificationManager::class.java)
            if (nm.getNotificationChannel(id) == null) {
                val ch = NotificationChannel(
                    id,
                    "LunaCast broadcast",
                    NotificationManager.IMPORTANCE_LOW,
                ).apply {
                    description = "Shown while LunaCast is capturing your screen."
                    setShowBadge(false)
                }
                nm.createNotificationChannel(ch)
            }
        }
        return id
    }

    private fun setupEncoderAndVirtualDisplay() {
        val (width, height, dpi) = screenMetrics()

        val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
            setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
            setInteger(MediaFormat.KEY_BIT_RATE, 4_000_000)         // 4 Mbps
            setInteger(MediaFormat.KEY_FRAME_RATE, 30)
            setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2)         // 2s keyframes for FB Live
            setInteger(MediaFormat.KEY_PROFILE, MediaCodecInfo.CodecProfileLevel.AVCProfileMain)
            setInteger(MediaFormat.KEY_LEVEL, MediaCodecInfo.CodecProfileLevel.AVCLevel4)
        }

        val codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
        codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
        val inputSurface = codec.createInputSurface()
        codec.start()
        encoder = codec

        virtualDisplay = projection?.createVirtualDisplay(
            "LunaCast",
            width, height, dpi,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
            inputSurface,
            null,
            null,
        )
    }

    @Suppress("DEPRECATION")
    private fun screenMetrics(): Triple<Int, Int, Int> {
        val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        val metrics = DisplayMetrics()
        wm.defaultDisplay.getRealMetrics(metrics)
        return Triple(metrics.widthPixels, metrics.heightPixels, metrics.densityDpi)
    }

    private fun stopCapture() {
        try { virtualDisplay?.release() } catch (_: Throwable) {}
        try { encoder?.stop(); encoder?.release() } catch (_: Throwable) {}
        try { projection?.stop() } catch (_: Throwable) {}
        virtualDisplay = null
        encoder = null
        projection = null
        try { wakeLock?.release() } catch (_: Throwable) {}
        wakeLock = null

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
    }

    override fun onDestroy() {
        stopCapture()
        super.onDestroy()
    }

    companion object {
        const val ACTION_START = "engr.luna.lunacast.START_CAPTURE"
        const val ACTION_STOP = "engr.luna.lunacast.STOP_CAPTURE"
        const val EXTRA_RESULT_CODE = "resultCode"
        const val EXTRA_RESULT_DATA = "resultData"
        const val EXTRA_RELAY_URL = "relayUrl"
        const val EXTRA_RELAY_TOKEN = "relayToken"
        const val EXTRA_RTMPS_URL = "rtmpsUrl"
        const val EXTRA_STREAM_KEY = "streamKey"
        const val EXTRA_INCLUDE_MIC = "includeMic"
        private const val NOTIF_ID = 0x10CA
    }
}
