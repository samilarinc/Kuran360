package expo.modules.prayernotification

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.WindowManager
import android.widget.TextView

private const val EXTRA_TITLE = "title"
private const val EXTRA_TIME = "time"
private const val EXTRA_LOCATION = "location"
private const val EXTRA_INFO = "info"
private const val EXTRA_ASK = "ask"
private const val EXTRA_PRAYED = "prayed"
private const val EXTRA_NOT_PRAYED = "notPrayed"
private const val EXTRA_DISMISS = "dismiss"
private const val EXTRA_SNOOZE = "snooze"

/** A full-screen alert closes on its own after this long, so it doesn't wait over the lock screen for hours. */
private const val SCREEN_MAX_MS = 10 * 60_000L

/**
 * A screen shown over the lock screen from a full-screen notification: turns the screen on, closes
 * when `closeAction` is broadcast (with a matching intent, see `closes`) or after ten minutes. Plain
 * Views in the app's palette (res/layout, colors following the system's night mode).
 */
abstract class PrayerScreenActivity : Activity() {
  private val handler = Handler(Looper.getMainLooper())
  private val autoClose = Runnable { finish() }
  private var receiver: BroadcastReceiver? = null

  protected abstract val layout: Int

  protected abstract val closeAction: String

  protected open fun closes(intent: Intent) = true

  protected abstract fun bind(intent: Intent)

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      @Suppress("DEPRECATION")
      window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
    }
    setContentView(layout)
    // The volume keys set the alarm volume here
    volumeControlStream = AudioManager.STREAM_ALARM
    val closeReceiver = object : BroadcastReceiver() {
      override fun onReceive(context: Context, intent: Intent) {
        if (closes(intent)) finish()
      }
    }
    val filter = IntentFilter(closeAction)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      registerReceiver(closeReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
    } else {
      @Suppress("UnspecifiedRegisterReceiverFlag")
      registerReceiver(closeReceiver, filter)
    }
    receiver = closeReceiver
    handler.postDelayed(autoClose, SCREEN_MAX_MS)
    bind(intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    handler.removeCallbacks(autoClose)
    handler.postDelayed(autoClose, SCREEN_MAX_MS)
    bind(intent)
  }

  override fun onDestroy() {
    handler.removeCallbacks(autoClose)
    receiver?.let { unregisterReceiver(it) }
    receiver = null
    super.onDestroy()
  }

  /** Sets a line's text, hiding it when there is none */
  protected fun setLine(id: Int, text: String?) {
    val view = findViewById<TextView>(id)
    view.text = text.orEmpty()
    view.visibility = if (text.isNullOrBlank()) View.GONE else View.VISIBLE
  }
}

/**
 * The prayer time alert, full screen (the "Vakit girince tam ekran göster" setting): the prayer's
 * name, time, location and Hijri date, "Kıldım" / "Kılmadım" when kaza tracking asks about it (they
 * answer exactly like the notification's buttons) and "Kapat".
 */
class PrayerAlertActivity : PrayerScreenActivity() {
  override val layout = R.layout.prayer_alert_screen

  override val closeAction = ACTION_ALERT_CLOSED

  private val notificationId get() = intent.getIntExtra(EXTRA_NOTIFICATION, 0)

  override fun closes(intent: Intent) = intent.getIntExtra(EXTRA_NOTIFICATION, -1) == notificationId

  override fun bind(intent: Intent) {
    setLine(R.id.prayer_screen_info, intent.getStringExtra(EXTRA_INFO))
    setLine(R.id.prayer_screen_title, intent.getStringExtra(EXTRA_TITLE))
    setLine(R.id.prayer_screen_time, intent.getStringExtra(EXTRA_TIME))
    setLine(R.id.prayer_screen_location, intent.getStringExtra(EXTRA_LOCATION))
    val date = intent.getStringExtra(EXTRA_DATE).orEmpty()
    val index = intent.getIntExtra(EXTRA_INDEX, -1)
    val id = intent.getIntExtra(EXTRA_NOTIFICATION, 0)
    // Answered from the notification meanwhile: no more question
    val ask = intent.getBooleanExtra(EXTRA_ASK, false) && date.isNotEmpty() && !PrayerNotifier.isAnswered(this, date, index)
    findViewById<View>(R.id.prayer_screen_answers).visibility = if (ask) View.VISIBLE else View.GONE
    findViewById<TextView>(R.id.prayer_screen_prayed).apply {
      text = intent.getStringExtra(EXTRA_PRAYED)
      setOnClickListener { answer(ACTION_PRAYED, date, index, id) }
    }
    findViewById<TextView>(R.id.prayer_screen_not_prayed).apply {
      text = intent.getStringExtra(EXTRA_NOT_PRAYED)
      setOnClickListener { answer(ACTION_MISSED, date, index, id) }
    }
    findViewById<TextView>(R.id.prayer_screen_dismiss).apply {
      text = intent.getStringExtra(EXTRA_DISMISS)
      setOnClickListener {
        // Unanswered, the notification keeps its "Kıldım" / "Kılmadım" for later
        if (!ask) PrayerNotifier.notificationManager(this@PrayerAlertActivity).cancel(id)
        finish()
      }
    }
  }

  private fun answer(action: String, date: String, index: Int, id: Int) {
    PrayerNotifier.onAnswer(this, PrayerNotifier.answerIntent(this, action, date, index, id))
    finish()
  }

  companion object {
    internal fun intent(
      context: Context,
      title: String,
      time: String,
      location: String,
      info: String,
      date: String,
      index: Int,
      notificationId: Int,
      ask: Boolean,
      texts: Texts,
    ): Intent = Intent(context, PrayerAlertActivity::class.java)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION)
      .putExtra(EXTRA_TITLE, title)
      .putExtra(EXTRA_TIME, time)
      .putExtra(EXTRA_LOCATION, location)
      .putExtra(EXTRA_INFO, info)
      .putExtra(EXTRA_DATE, date)
      .putExtra(EXTRA_INDEX, index)
      .putExtra(EXTRA_NOTIFICATION, notificationId)
      .putExtra(EXTRA_ASK, ask)
      .putExtra(EXTRA_PRAYED, texts.prayed)
      .putExtra(EXTRA_NOT_PRAYED, texts.notPrayed)
      .putExtra(EXTRA_DISMISS, texts.dismiss)
  }
}

/**
 * The ringing morning alarm, full screen: the time (a live clock), "Sabah namazı", today's imsak and
 * güneş, the location and the Hijri date, with "Ertele (N dk)" and "Kapat". Closes when the alarm
 * stops, from here, the notification or the ten-minute limit.
 */
class PrayerAlarmActivity : PrayerScreenActivity() {
  override val layout = R.layout.prayer_alarm_screen

  override val closeAction = ACTION_ALARM_STOPPED

  override fun bind(intent: Intent) {
    setLine(R.id.prayer_screen_info, intent.getStringExtra(EXTRA_INFO))
    setLine(R.id.prayer_screen_title, intent.getStringExtra(EXTRA_TITLE))
    setLine(R.id.prayer_screen_times, intent.getStringExtra(EXTRA_TIME))
    setLine(R.id.prayer_screen_location, intent.getStringExtra(EXTRA_LOCATION))
    findViewById<TextView>(R.id.prayer_screen_snooze).apply {
      text = intent.getStringExtra(EXTRA_SNOOZE)
      setOnClickListener {
        PrayerMorningAlarm.snooze(this@PrayerAlarmActivity)
        finish()
      }
    }
    findViewById<TextView>(R.id.prayer_screen_dismiss).apply {
      text = intent.getStringExtra(EXTRA_DISMISS)
      setOnClickListener {
        PrayerMorningAlarm.dismiss(this@PrayerAlarmActivity)
        finish()
      }
    }
  }

  companion object {
    internal fun intent(context: Context, ring: AlarmRing): Intent = Intent(context, PrayerAlarmActivity::class.java)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION)
      .putExtra(EXTRA_TITLE, ring.title)
      .putExtra(EXTRA_TIME, ring.times)
      .putExtra(EXTRA_LOCATION, ring.location)
      .putExtra(EXTRA_INFO, ring.info)
      .putExtra(EXTRA_SNOOZE, ring.snoozeLabel)
      .putExtra(EXTRA_DISMISS, ring.dismissLabel)
  }
}
