package expo.modules.tawaftracker

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.media.AudioAttributes
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.util.Log
import androidx.core.content.ContextCompat
import androidx.core.os.bundleOf
import kotlin.math.sqrt

private const val TAG = "TawafTrackerService"
private const val CHANNEL_ID = "tawaf_counter"
private const val NOTIFICATION_ID = 7301
private const val EXTRA_TITLE = "title"
private const val EXTRA_TEXT = "text"
/** The longest a tawaf may take, prayers in between included; a counter left on by mistake stops then. */
private const val MAX_DURATION_MS = 4 * 60 * 60 * 1000L
private const val MAX_LOCATION_AGE_MS = 10_000L

/** Location and motion updates that go on with the screen off, as a foreground service. */
class TawafTrackerService : Service(), LocationListener, SensorEventListener {
  private var thread: HandlerThread? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private val motion = MotionReader { data -> listener?.invoke("onMotion", data) }
  private val mainHandler = Handler(Looper.getMainLooper())
  private val timeUp = Runnable { stopAndTell() }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val notification = buildNotification(this, intent?.getStringExtra(EXTRA_TITLE).orEmpty(), intent?.getStringExtra(EXTRA_TEXT).orEmpty())
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
      } else {
        startForeground(NOTIFICATION_ID, notification)
      }
      if (thread == null) startUpdates()
    } catch (e: Exception) {
      // The permission was taken back, or the app went to the background in the meantime
      Log.w(TAG, "Couldn't start", e)
      stopAndTell()
    }
    // The count lives in JS: a service without the app has nothing to do
    return START_NOT_STICKY
  }

  /** Ends counting from this side, so that the app doesn't go on showing it. */
  private fun stopAndTell() {
    listener?.invoke("onStopped", Bundle())
    stopSelf()
  }

  @SuppressLint("MissingPermission")
  private fun startUpdates() {
    val worker = HandlerThread("tawaf-tracker").apply { start() }
    thread = worker

    val locations = getSystemService(LocationManager::class.java)
    // The fused provider already joins the others; mixing them in would count the same error twice
    val fused = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && locations.hasProvider(LocationManager.FUSED_PROVIDER)) LocationManager.FUSED_PROVIDER else null
    val providers = if (fused != null) listOf(fused) else listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER).filter { it in locations.allProviders }
    for (provider in providers) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val request = android.location.LocationRequest.Builder(1000L).setQuality(android.location.LocationRequest.QUALITY_HIGH_ACCURACY).build()
        locations.requestLocationUpdates(provider, request, { Handler(worker.looper).post(it) }, this)
      } else {
        locations.requestLocationUpdates(provider, 1000L, 0f, this, worker.looper)
      }
    }

    val sensors = getSystemService(SensorManager::class.java)
    val handler = Handler(worker.looper)
    for (type in listOf(Sensor.TYPE_ACCELEROMETER, Sensor.TYPE_GYROSCOPE)) {
      sensors.getDefaultSensor(type)?.let { sensors.registerListener(this, it, SensorManager.SENSOR_DELAY_GAME, handler) }
    }

    wakeLock = getSystemService(PowerManager::class.java)
      .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "kuran360:tawaf")
      // Held a little longer, so that the phone is awake when the time is up
      .apply { acquire(MAX_DURATION_MS + 60_000L) }
    mainHandler.postDelayed(timeUp, MAX_DURATION_MS)
  }

  override fun onLocationChanged(location: Location) {
    if (!location.hasAccuracy()) return
    // A cached one says nothing about where the walker is now
    if (SystemClock.elapsedRealtime() - location.elapsedRealtimeNanos / 1_000_000 > MAX_LOCATION_AGE_MS) return
    listener?.invoke("onLocation", bundleOf(
      "time" to SystemClock.elapsedRealtime().toDouble(),
      "latitude" to location.latitude,
      "longitude" to location.longitude,
      "accuracy" to location.accuracy.toDouble(),
    ))
  }

  // Abstract before Android 11
  override fun onProviderEnabled(provider: String) {}
  override fun onProviderDisabled(provider: String) {}
  @Deprecated("Called before Android 10")
  override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}

  override fun onSensorChanged(event: SensorEvent) = motion.add(event)

  override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}

  override fun onTaskRemoved(rootIntent: Intent?) = stopAndTell()

  override fun onDestroy() {
    mainHandler.removeCallbacks(timeUp)
    getSystemService(LocationManager::class.java).removeUpdates(this)
    getSystemService(SensorManager::class.java).unregisterListener(this)
    thread?.quitSafely()
    thread = null
    wakeLock?.let { if (it.isHeld) it.release() }
    wakeLock = null
    super.onDestroy()
  }

  companion object {
    /** Set by the module while JS is counting. */
    @Volatile
    var listener: ((event: String, data: Bundle) -> Unit)? = null

    fun start(context: Context, title: String, text: String) {
      ContextCompat.startForegroundService(context, Intent(context, TawafTrackerService::class.java).putExtra(EXTRA_TITLE, title).putExtra(EXTRA_TEXT, text))
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, TawafTrackerService::class.java))
    }

    fun announce(context: Context, title: String, text: String, alert: String) {
      // After the last lap the service is stopped, and its notification goes with it
      if (alert != "finished") {
        context.getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, buildNotification(context, title, text))
      }
      vibrate(context, when (alert) {
        "finished" -> longArrayOf(0, 700, 250, 700, 250, 700)
        "uncertain" -> longArrayOf(0, 120, 120, 120, 120, 120, 120, 120)
        else -> longArrayOf(0, 500, 200, 500)
      })
    }

    private fun vibrate(context: Context, pattern: LongArray) {
      val vibrator = context.getSystemService(Vibrator::class.java) ?: return
      // Let through with the screen off and, unlike a notification's, also in silent mode
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        vibrator.vibrate(VibrationEffect.createWaveform(pattern, -1), VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
        return
      }
      val attributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        @Suppress("DEPRECATION")
        vibrator.vibrate(VibrationEffect.createWaveform(pattern, -1), attributes)
      } else {
        @Suppress("DEPRECATION")
        vibrator.vibrate(pattern, -1, attributes)
      }
    }

    private fun buildNotification(context: Context, title: String, text: String): Notification {
      val manager = context.getSystemService(NotificationManager::class.java)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        manager.createNotificationChannel(NotificationChannel(CHANNEL_ID, context.getString(R.string.tawaf_channel), NotificationManager.IMPORTANCE_LOW))
      }
      val open = context.packageManager.getLaunchIntentForPackage(context.packageName)
        ?.let { PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT) }
      @Suppress("DEPRECATION")
      val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(context, CHANNEL_ID) else Notification.Builder(context).setPriority(Notification.PRIORITY_LOW)
      return builder
        .setSmallIcon(R.drawable.ic_stat_tawaf)
        .setContentTitle(title)
        .setContentText(text)
        .setContentIntent(open)
        .setOngoing(true)
        .setVisibility(Notification.VISIBILITY_PUBLIC)
        .setCategory(Notification.CATEGORY_WORKOUT)
        .apply { if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE) }
        .build()
    }
  }
}

/** Sums up the turn around the vertical and the steps, about once a second. */
private class MotionReader(private val report: (Bundle) -> Unit) {
  // Which way is up in the phone's own axes: the accelerometer without its fast changes
  private val up = FloatArray(3)
  private var hasUp = false
  private var accelerometerTime = 0L
  private var gyroscopeTime = 0L
  private var turn = 0.0
  private var steps = 0
  private var seconds = 0.0
  private var lastStep = 0L
  private var stepArmed = true

  fun add(event: SensorEvent) {
    val (x, y, z) = event.values
    if (event.sensor.type == Sensor.TYPE_ACCELEROMETER) {
      val elapsed = if (accelerometerTime == 0L) 0f else ((event.timestamp - accelerometerTime) / 1e9f).coerceIn(0f, 1f)
      accelerometerTime = event.timestamp
      val share = if (hasUp) elapsed / (1f + elapsed) else 1f
      hasUp = true
      up[0] += share * (x - up[0])
      up[1] += share * (y - up[1])
      up[2] += share * (z - up[2])
      val length = length()
      if (length > 1f) countStep(event.timestamp, (x * up[0] + y * up[1] + z * up[2]) / length - length)
      return
    }
    val elapsed = (event.timestamp - gyroscopeTime) / 1e9
    gyroscopeTime = event.timestamp
    val length = length()
    if (elapsed !in 0.0..0.5 || length <= 1f) return
    turn += Math.toDegrees((x * up[0] + y * up[1] + z * up[2]) / length * elapsed)
    seconds += elapsed
    if (seconds < 1) return
    report(bundleOf("time" to SystemClock.elapsedRealtime().toDouble(), "turn" to turn, "steps" to steps, "seconds" to seconds))
    turn = 0.0
    steps = 0
    seconds = 0.0
  }

  private fun length() = sqrt(up[0] * up[0] + up[1] * up[1] + up[2] * up[2])

  /** `vertical`: acceleration up or down in m/s², without gravity. */
  private fun countStep(time: Long, vertical: Float) {
    if (vertical < 0.3f) stepArmed = true
    if (stepArmed && vertical > 1f && time - lastStep > 300_000_000L) {
      stepArmed = false
      lastStep = time
      steps++
    }
  }
}
