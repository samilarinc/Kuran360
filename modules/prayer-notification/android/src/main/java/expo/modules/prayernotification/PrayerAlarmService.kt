package expo.modules.prayernotification

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Log

/** The morning alarm stops on its own after ringing this long untouched. */
private const val MAX_RING_MS = 10 * 60_000L

/** Buzz, pause, repeated */
private val VIBRATION_PATTERN = longArrayOf(0, 800, 700)

/**
 * Rings the morning alarm (see PrayerMorningAlarm): plays its sound in a loop on the alarm stream, so
 * it sounds in silent and vibrate mode too, vibrates if that is on, and holds the alarm notification
 * with its full-screen PrayerAlarmActivity. Stopped by "Ertele" / "Kapat", or after ten minutes.
 */
class PrayerAlarmService : Service() {
  private var player: MediaPlayer? = null
  private var vibrator: Vibrator? = null
  private var focusRequest: AudioFocusRequest? = null
  private var ringing = false
  private val handler = Handler(Looper.getMainLooper())
  private val timeout = Runnable { PrayerMorningAlarm.dismiss(this) }

  private val alarmAttributes: AudioAttributes = AudioAttributes.Builder()
    .setUsage(AudioAttributes.USAGE_ALARM)
    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
    .build()

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val ring = PrayerMorningAlarm.ring(this)
    if (ring == null) {
      stopSelf()
      return START_NOT_STICKY
    }
    val notification = PrayerMorningAlarm.notification(this, ring)
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        startForeground(MORNING_ALARM_NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
      } else {
        startForeground(MORNING_ALARM_NOTIFICATION_ID, notification)
      }
    } catch (e: Exception) {
      // Refused in the background: show the full-screen notification on its own
      Log.w("PrayerAlarmService", "Couldn't start in the foreground", e)
      PrayerNotifier.notificationManager(this).notify(MORNING_ALARM_NOTIFICATION_ID, notification)
      stopSelf()
      return START_NOT_STICKY
    }
    // A snooze that ends while it is still ringing starts it over
    stopSound()
    ringing = true
    requestFocus()
    startSound(ring.sound)
    if (ring.vibrate) startVibration()
    handler.removeCallbacks(timeout)
    handler.postDelayed(timeout, MAX_RING_MS)
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    handler.removeCallbacks(timeout)
    if (ringing) {
      stopSound()
      abandonFocus()
      stopForeground(STOP_FOREGROUND_REMOVE)
      ringing = false
    }
    super.onDestroy()
  }

  /** The user's sound, else the system's alarm sound, else the ringtone or the notification sound. */
  private fun startSound(sound: String) {
    val custom = if (sound != "alarm") PrayerSoundProvider.soundFile(this, sound).takeIf { it.isFile }?.let { Uri.fromFile(it) } else null
    val candidates = listOfNotNull(
      custom,
      RingtoneManager.getActualDefaultRingtoneUri(this, RingtoneManager.TYPE_ALARM),
      RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
      RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
      RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
    )
    for (uri in candidates) {
      val next = MediaPlayer()
      try {
        next.setAudioAttributes(alarmAttributes)
        next.setDataSource(this, uri)
        next.isLooping = true
        next.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK)
        next.prepare()
        next.start()
        player = next
        return
      } catch (e: Exception) {
        Log.w("PrayerAlarmService", "Couldn't play $uri", e)
        next.release()
      }
    }
  }

  private fun startVibration() {
    val vib = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      getSystemService(VibratorManager::class.java)?.defaultVibrator
    } else {
      @Suppress("DEPRECATION")
      getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
    } ?: return
    if (!vib.hasVibrator()) return
    vibrateAlarm(vib)
    vibrator = vib
  }

  @Suppress("DEPRECATION")
  private fun vibrateAlarm(vib: Vibrator) {
    when {
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU ->
        vib.vibrate(VibrationEffect.createWaveform(VIBRATION_PATTERN, 0), VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.O -> vib.vibrate(VibrationEffect.createWaveform(VIBRATION_PATTERN, 0), alarmAttributes)
      else -> vib.vibrate(VIBRATION_PATTERN, 0)
    }
  }

  private fun stopSound() {
    player?.let {
      try {
        it.stop()
      } catch (_: IllegalStateException) {
      }
      it.release()
    }
    player = null
    vibrator?.cancel()
    vibrator = null
  }

  /** Pauses music and other audio while it rings */
  private fun requestFocus() {
    val audio = getSystemService(AudioManager::class.java) ?: return
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(alarmAttributes).build()
      audio.requestAudioFocus(request)
      focusRequest = request
    } else {
      @Suppress("DEPRECATION")
      audio.requestAudioFocus(null, AudioManager.STREAM_ALARM, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
    }
  }

  private fun abandonFocus() {
    val audio = getSystemService(AudioManager::class.java) ?: return
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      focusRequest?.let { audio.abandonAudioFocusRequest(it) }
    } else {
      @Suppress("DEPRECATION")
      audio.abandonAudioFocus(null)
    }
    focusRequest = null
  }
}
