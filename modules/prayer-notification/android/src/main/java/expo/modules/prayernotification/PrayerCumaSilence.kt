package expo.modules.prayernotification

import android.content.Context
import android.media.AudioManager
import android.util.Log

/** The Friday the phone was last silenced on ("yyyy-MM-dd"), so it is silenced once even if the user turns the sound back on */
private const val KEY_SILENCED_DATE = "cuma_silenced_date"
/** Set while the ringer is on vibrate because of Cuma, so only a change this app made is undone */
private const val KEY_RESTORE = "cuma_restore"

/**
 * Cuma silence: on Fridays the ringer goes to vibrate from öğle for `cumaSilence` minutes, then back
 * to normal. Only a phone that rings normally is silenced, and only one still on vibrate is turned
 * back, so a phone the user silenced on their own stays as they left it. Vibrate needs no Do Not
 * Disturb access (switching to or from silent does), so there is no permission to ask for.
 * PrayerNotifier schedules an alert at both edges of the window and calls apply() whenever an alert
 * fires or the notifications are refreshed (boot, clock change, new settings).
 */
internal object PrayerCumaSilence {
  private const val TAG = "PrayerCumaSilence"

  /** Silences the phone inside the window and turns its sound back on after it; `config` null when notifications are off. */
  fun apply(context: Context, config: Config?, now: Long = System.currentTimeMillis()) {
    val date = config?.let { silencedFriday(it, now) }?.date
    if (date != null) {
      val prefs = PrayerNotifier.prefs(context)
      if (prefs.getString(KEY_SILENCED_DATE, null) == date) return
      prefs.edit().putString(KEY_SILENCED_DATE, date).apply()
      val audio = audioManager(context)
      if (audio.ringerMode != AudioManager.RINGER_MODE_NORMAL) return
      if (setRinger(audio, AudioManager.RINGER_MODE_VIBRATE)) prefs.edit().putBoolean(KEY_RESTORE, true).apply()
    } else {
      restore(context)
    }
  }

  /** Turns the sound back on if Cuma silenced it and the user hasn't changed the ringer since. */
  fun restore(context: Context) {
    val prefs = PrayerNotifier.prefs(context)
    if (!prefs.getBoolean(KEY_RESTORE, false)) return
    prefs.edit().remove(KEY_RESTORE).apply()
    val audio = audioManager(context)
    if (audio.ringerMode == AudioManager.RINGER_MODE_VIBRATE) setRinger(audio, AudioManager.RINGER_MODE_NORMAL)
  }

  private fun audioManager(context: Context) = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager

  /** Some devices refuse ringer changes (Do Not Disturb rules, OEM restrictions); then the phone is left alone. */
  private fun setRinger(audio: AudioManager, mode: Int) = try {
    audio.ringerMode = mode
    true
  } catch (e: SecurityException) {
    Log.w(TAG, "Can't change the ringer mode", e)
    false
  }
}
