package expo.modules.walkrecorder

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.drawable.Icon
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.location.GnssMeasurementsEvent
import android.location.GnssNavigationMessage
import android.location.GnssStatus
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.location.OnNmeaMessageListener
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.PowerManager
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.util.Log
import androidx.core.content.ContextCompat
import androidx.core.os.bundleOf
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedWriter
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.zip.GZIPOutputStream

private const val TAG = "WalkRecorderService"
private const val CHANNEL_ID = "walk_recorder"
private const val NOTIFICATION_ID = 7302
private const val ACTION_MARK = "mark"
private const val EXTRA_KIND = "kind"
private const val EXTRA_TITLE = "title"
private const val EXTRA_MARK_LABEL = "markLabel"
private const val MAX_DURATION_MS = 4 * 60 * 60 * 1000L
private const val FLUSH_EVERY_MS = 10_000L

/**
 * Writes one gzipped text file per walk. The first line is JSON about the phone; every other one is
 * `type,milliseconds since boot,values`:
 * a accelerometer, g gyroscope, m magnetometer, p barometer, k mark (its number),
 * A, G, M the same three before the phone's own correction, followed by the bias it estimates on each axis,
 * q orientation (rotation vector x, y, z, w, accuracy in radians), w the same without the magnetometer,
 * y a sensor's accuracy changed (Android's sensor type, 0 unreliable to 3 high),
 * l location (provider, lat, lon, accuracy, altitude, speed, bearing; since format 2 also UTC ms, vertical, speed and
 *   bearing accuracy, altitude above sea level and its accuracy, mock, and the provider's extras as key=value;...),
 * n NMEA sentence as the receiver sent it, commas included (GGA: satellites used, HDOP; GSA: PDOP, HDOP, VDOP),
 * s one satellite in view (constellation, id, C/N0, elevation, azimuth, used in the fix, ephemeris, almanac, carrier
 *   Hz, baseband C/N0), a group per second with the same time,
 * f receiver event (started, stopped, first fix with its ms),
 * c receiver clock and r raw measurement of one satellite, in the order writeClock and writeMeasurements list them,
 * b the receiver's gain (constellation, carrier Hz, dB), Android 13+,
 * v navigation message (satellite, type, message, submessage, status, data in hex).
 * A value the phone doesn't give is left empty.
 */
class WalkRecorderService : Service(), LocationListener, SensorEventListener {
  private var thread: HandlerThread? = null
  private var handler: Handler? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private var writer: BufferedWriter? = null
  private var partFile: File? = null
  private var gnssStatus: GnssStatus.Callback? = null
  private var gnssMeasurements: GnssMeasurementsEvent.Callback? = null
  private var gnssNavigation: GnssNavigationMessage.Callback? = null
  private var nmea: OnNmeaMessageListener? = null
  private var title = ""
  private var markLabel = ""

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_MARK) {
      if (thread == null) stopSelf() else addMark()
      return START_NOT_STICKY
    }
    if (thread != null) return START_NOT_STICKY
    title = intent?.getStringExtra(EXTRA_TITLE).orEmpty()
    markLabel = intent?.getStringExtra(EXTRA_MARK_LABEL).orEmpty()
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        startForeground(NOTIFICATION_ID, buildNotification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
      } else {
        startForeground(NOTIFICATION_ID, buildNotification())
      }
      startRecording(intent?.getStringExtra(EXTRA_KIND) ?: "tawaf")
    } catch (e: Exception) {
      Log.w(TAG, "Couldn't start", e)
      stopSelf()
    }
    return START_NOT_STICKY
  }

  @SuppressLint("MissingPermission")
  private fun startRecording(walk: String) {
    val name = "$walk-${SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(Date())}.csv.gz"
    val part = File(folder(this), "$name.part")
    partFile = part
    val output = GZIPOutputStream(FileOutputStream(part), 8192, true).bufferedWriter()
    writer = output
    val sensors = getSystemService(SensorManager::class.java)
    val used = listOf(
      Sensor.TYPE_ACCELEROMETER to SensorManager.SENSOR_DELAY_GAME,
      Sensor.TYPE_GYROSCOPE to SensorManager.SENSOR_DELAY_GAME,
      Sensor.TYPE_MAGNETIC_FIELD to 100_000,
      Sensor.TYPE_PRESSURE to 200_000,
      Sensor.TYPE_ACCELEROMETER_UNCALIBRATED to SensorManager.SENSOR_DELAY_GAME,
      Sensor.TYPE_GYROSCOPE_UNCALIBRATED to SensorManager.SENSOR_DELAY_GAME,
      Sensor.TYPE_MAGNETIC_FIELD_UNCALIBRATED to 100_000,
      Sensor.TYPE_ROTATION_VECTOR to SensorManager.SENSOR_DELAY_GAME,
      Sensor.TYPE_GAME_ROTATION_VECTOR to SensorManager.SENSOR_DELAY_GAME,
    ).mapNotNull { (type, delay) -> sensors.getDefaultSensor(type)?.to(delay) }
    val locations = getSystemService(LocationManager::class.java)
    output.write(JSONObject()
      .put("format", 2).put("kind", walk).put("model", "${Build.MANUFACTURER} ${Build.MODEL}").put("sdk", Build.VERSION.SDK_INT)
      .put("startedAt", System.currentTimeMillis()).put("sinceBoot", SystemClock.elapsedRealtime())
      .put("sensors", used.joinToString { it.first.name })
      // Range and resolution in the sensor's unit, shortest time between two samples in microseconds
      .put("sensorDetails", JSONArray(used.map { (sensor, _) ->
        JSONObject().put("type", sensor.type).put("name", sensor.name).put("vendor", sensor.vendor).put("version", sensor.version)
          .put("range", sensor.maximumRange.toString()).put("resolution", sensor.resolution.toString()).put("minDelay", sensor.minDelay)
      }))
      .apply {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) put("gnss", locations.gnssHardwareModelName).put("gnssYear", locations.gnssYearOfHardware)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) put("gnssCapabilities", locations.gnssCapabilities.toString())
      }.toString())
    output.newLine()

    val worker = HandlerThread("walk-recorder").apply { start() }
    thread = worker
    val handler = Handler(worker.looper)
    this.handler = handler
    for ((sensor, delay) in used) sensors.registerListener(this, sensor, delay, handler)

    val wanted = mutableListOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) wanted.add(LocationManager.FUSED_PROVIDER)
    for (provider in wanted.filter { it in locations.allProviders }) {
      locations.requestLocationUpdates(provider, 1000L, 0f, this, worker.looper)
    }

    listenToSatellites(locations, handler)

    wakeLock = getSystemService(PowerManager::class.java)
      .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "kuran360:walk-recorder")
      .apply { acquire(MAX_DURATION_MS + 60_000L) }
    handler.postDelayed(object : Runnable {
      override fun run() {
        // What is flushed can be read even if the app is killed
        attempt { writer?.flush() }
        handler.postDelayed(this, FLUSH_EVERY_MS)
      }
    }, FLUSH_EVERY_MS)
    handler.postDelayed({ stopSelf() }, MAX_DURATION_MS)

    kind = walk
    startedAt = System.currentTimeMillis()
    marks = 0
    onChanged?.invoke()
  }

  /** A full disk ends the recording; what was written stays. */
  private fun attempt(write: () -> Unit) {
    try {
      write()
    } catch (e: IOException) {
      Log.w(TAG, "Couldn't write", e)
      writer = null
      stopSelf()
    }
  }

  private fun line(type: Char, time: Long, values: String) = attempt {
    writer?.run { append(type).append(',').append(time.toString()).append(',').append(values).append('\n') }
  }

  override fun onSensorChanged(event: SensorEvent) {
    val type = when (event.sensor.type) {
      Sensor.TYPE_ACCELEROMETER -> 'a'
      Sensor.TYPE_GYROSCOPE -> 'g'
      Sensor.TYPE_MAGNETIC_FIELD -> 'm'
      Sensor.TYPE_ACCELEROMETER_UNCALIBRATED -> 'A'
      Sensor.TYPE_GYROSCOPE_UNCALIBRATED -> 'G'
      Sensor.TYPE_MAGNETIC_FIELD_UNCALIBRATED -> 'M'
      Sensor.TYPE_ROTATION_VECTOR -> 'q'
      Sensor.TYPE_GAME_ROTATION_VECTOR -> 'w'
      else -> 'p'
    }
    // Some phones pad the array of the simple sensors
    val count = when (type) { 'p' -> 1; 'a', 'g', 'm' -> 3; else -> event.values.size }
    line(type, event.timestamp / 1_000_000, event.values.take(count).joinToString(","))
  }

  override fun onLocationChanged(location: Location) {
    val precise = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
    val seaLevel = Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE
    @Suppress("DEPRECATION")
    val extras = location.extras?.let { all -> all.keySet().joinToString(";") { "$it=${all.get(it)}" } }.orEmpty()
    line('l', location.elapsedRealtimeNanos / 1_000_000, values(
      location.provider, location.latitude, location.longitude, location.accuracy, location.altitude, location.speed, location.bearing,
      location.time,
      if (precise && location.hasVerticalAccuracy()) location.verticalAccuracyMeters else null,
      if (precise && location.hasSpeedAccuracy()) location.speedAccuracyMetersPerSecond else null,
      if (precise && location.hasBearingAccuracy()) location.bearingAccuracyDegrees else null,
      if (seaLevel && location.hasMslAltitude()) location.mslAltitudeMeters else null,
      if (seaLevel && location.hasMslAltitudeAccuracy()) location.mslAltitudeAccuracyMeters else null,
      @Suppress("DEPRECATION") flag(location.isFromMockProvider),
      extras.replace(',', ' ').replace('\n', ' '),
    ))
  }

  private fun values(vararg all: Any?) = all.joinToString(",") { it?.toString().orEmpty() }

  private fun flag(on: Boolean) = if (on) 1 else 0

  /** Each on its own: a receiver that lacks one still gives the others. */
  @SuppressLint("MissingPermission")
  private fun listenToSatellites(locations: LocationManager, handler: Handler) {
    fun listen(what: String, register: () -> Boolean) {
      val works = try { register() } catch (e: Exception) { Log.w(TAG, "No $what", e); false }
      line('f', SystemClock.elapsedRealtime(), "$what,${flag(works)}")
    }
    val status = object : GnssStatus.Callback() {
      override fun onStarted() = line('f', SystemClock.elapsedRealtime(), "started")
      override fun onStopped() = line('f', SystemClock.elapsedRealtime(), "stopped")
      override fun onFirstFix(ttffMillis: Int) = line('f', SystemClock.elapsedRealtime(), "firstFix,$ttffMillis")
      override fun onSatelliteStatusChanged(status: GnssStatus) = writeSatellites(status)
    }
    val measurements = object : GnssMeasurementsEvent.Callback() {
      override fun onGnssMeasurementsReceived(event: GnssMeasurementsEvent) = writeMeasurements(event)
    }
    val navigation = object : GnssNavigationMessage.Callback() {
      override fun onGnssNavigationMessageReceived(event: GnssNavigationMessage) = line('v', SystemClock.elapsedRealtime(),
        values(event.svid, event.type, event.messageId, event.submessageId, event.status, event.data.joinToString("") { "%02x".format(it) }))
    }
    val sentences = OnNmeaMessageListener { message, _ -> line('n', SystemClock.elapsedRealtime(), message.trim()) }
    gnssStatus = status
    gnssMeasurements = measurements
    gnssNavigation = navigation
    nmea = sentences
    listen("status") { locations.registerGnssStatusCallback(status, handler) }
    listen("nmea") { locations.addNmeaListener(sentences, handler) }
    listen("measurements") { locations.registerGnssMeasurementsCallback(measurements, handler) }
    listen("navigation") { locations.registerGnssNavigationMessageCallback(navigation, handler) }
  }

  private fun writeSatellites(status: GnssStatus) {
    val time = SystemClock.elapsedRealtime()
    for (i in 0 until status.satelliteCount) {
      line('s', time, values(
        status.getConstellationType(i), status.getSvid(i), status.getCn0DbHz(i), status.getElevationDegrees(i), status.getAzimuthDegrees(i),
        flag(status.usedInFix(i)), flag(status.hasEphemerisData(i)), flag(status.hasAlmanacData(i)),
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && status.hasCarrierFrequencyHz(i)) status.getCarrierFrequencyHz(i) else null,
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && status.hasBasebandCn0DbHz(i)) status.getBasebandCn0DbHz(i) else null,
      ))
    }
  }

  private fun writeMeasurements(event: GnssMeasurementsEvent) {
    val time = SystemClock.elapsedRealtime()
    val clock = event.clock
    line('c', time, values(
      clock.timeNanos, if (clock.hasFullBiasNanos()) clock.fullBiasNanos else null, if (clock.hasBiasNanos()) clock.biasNanos else null,
      if (clock.hasBiasUncertaintyNanos()) clock.biasUncertaintyNanos else null,
      if (clock.hasDriftNanosPerSecond()) clock.driftNanosPerSecond else null,
      if (clock.hasDriftUncertaintyNanosPerSecond()) clock.driftUncertaintyNanosPerSecond else null,
      if (clock.hasTimeUncertaintyNanos()) clock.timeUncertaintyNanos else null,
      if (clock.hasLeapSecond()) clock.leapSecond else null, clock.hardwareClockDiscontinuityCount,
    ))
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      for (gain in event.gnssAutomaticGainControls) line('b', time, values(gain.constellationType, gain.carrierFrequencyHz, gain.levelDb))
    }
    for (m in event.measurements) {
      @Suppress("DEPRECATION")
      line('r', time, values(
        m.constellationType, m.svid, m.state, m.receivedSvTimeNanos, m.receivedSvTimeUncertaintyNanos, m.timeOffsetNanos, m.cn0DbHz,
        m.pseudorangeRateMetersPerSecond, m.pseudorangeRateUncertaintyMetersPerSecond,
        m.accumulatedDeltaRangeState, m.accumulatedDeltaRangeMeters, m.accumulatedDeltaRangeUncertaintyMeters,
        if (m.hasCarrierFrequencyHz()) m.carrierFrequencyHz else null, m.multipathIndicator, if (m.hasSnrInDb()) m.snrInDb else null,
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && m.hasAutomaticGainControlLevelDb()) m.automaticGainControlLevelDb else null,
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && m.hasCodeType()) m.codeType else null,
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && m.hasBasebandCn0DbHz()) m.basebandCn0DbHz else null,
      ))
    }
  }

  override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = line('y', SystemClock.elapsedRealtime(), values(sensor?.type, accuracy))

  // Abstract before Android 11
  override fun onProviderEnabled(provider: String) {}
  override fun onProviderDisabled(provider: String) {}
  @Deprecated("Called before Android 10")
  override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}

  private fun addMark() {
    val number = ++marks
    val time = SystemClock.elapsedRealtime()
    handler?.post { line('k', time, "$number") }
    @Suppress("DEPRECATION")
    getSystemService(Vibrator::class.java)?.let {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) it.vibrate(VibrationEffect.createOneShot(80, VibrationEffect.DEFAULT_AMPLITUDE)) else it.vibrate(80)
    }
    getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, buildNotification())
    onChanged?.invoke()
  }

  override fun onDestroy() {
    getSystemService(LocationManager::class.java).let { locations ->
      locations.removeUpdates(this)
      gnssStatus?.let(locations::unregisterGnssStatusCallback)
      gnssMeasurements?.let(locations::unregisterGnssMeasurementsCallback)
      gnssNavigation?.let(locations::unregisterGnssNavigationMessageCallback)
      nmea?.let(locations::removeNmeaListener)
    }
    getSystemService(SensorManager::class.java).unregisterListener(this)
    handler?.removeCallbacksAndMessages(null)
    val worker = thread
    // On the thread that writes, so that no line is being written while the file is closed
    handler?.post { attempt { writer?.close() } }
    worker?.quitSafely()
    worker?.join(3000)
    partFile?.let { it.renameTo(File(it.path.removeSuffix(".part"))) }
    thread = null
    handler = null
    wakeLock?.let { if (it.isHeld) it.release() }
    kind = null
    onChanged?.invoke()
    super.onDestroy()
  }

  private fun buildNotification(): Notification {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      getSystemService(NotificationManager::class.java)
        .createNotificationChannel(NotificationChannel(CHANNEL_ID, title, NotificationManager.IMPORTANCE_LOW))
    }
    val open = packageManager.getLaunchIntentForPackage(packageName)
      ?.let { PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT) }
    val mark = PendingIntent.getService(this, 1, markIntent(this), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    @Suppress("DEPRECATION")
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(this, CHANNEL_ID) else Notification.Builder(this)
    return builder
      .setSmallIcon(android.R.drawable.ic_menu_mylocation)
      .setContentTitle(title)
      .setContentText(if (marks > 0) "$marks" else null)
      .setContentIntent(open)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .addAction(Notification.Action.Builder(Icon.createWithResource(this, android.R.drawable.ic_menu_add), markLabel, mark).build())
      .apply { if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE) }
      .build()
  }

  companion object {
    @Volatile var onChanged: (() -> Unit)? = null
    @Volatile private var kind: String? = null
    @Volatile private var startedAt = 0L
    @Volatile private var marks = 0

    /** Outside the app's private storage, so that a cable is enough to copy them. */
    private fun folder(context: Context) = (context.getExternalFilesDir("walks") ?: File(context.filesDir, "walks")).apply { mkdirs() }

    private fun markIntent(context: Context) = Intent(context, WalkRecorderService::class.java).setAction(ACTION_MARK)

    fun state(context: Context): Bundle {
      if (kind == null) {
        // Left behind when the app was killed during a recording
        folder(context).listFiles { file -> file.name.endsWith(".part") }?.forEach { it.renameTo(File(it.path.removeSuffix(".part"))) }
      }
      val files = folder(context).listFiles { file -> file.name.endsWith(".gz") }.orEmpty().sortedByDescending { it.lastModified() }
      return bundleOf(
        "active" to (kind != null),
        "kind" to kind,
        "startedAt" to startedAt.toDouble(),
        "marks" to marks,
        "files" to ArrayList(files.map { it.path }),
      )
    }

    fun start(context: Context, kind: String, title: String, markLabel: String) {
      ContextCompat.startForegroundService(context, Intent(context, WalkRecorderService::class.java)
        .putExtra(EXTRA_KIND, kind).putExtra(EXTRA_TITLE, title).putExtra(EXTRA_MARK_LABEL, markLabel))
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, WalkRecorderService::class.java))
    }

    fun mark(context: Context) {
      if (kind != null) context.startService(markIntent(context))
    }
  }
}
