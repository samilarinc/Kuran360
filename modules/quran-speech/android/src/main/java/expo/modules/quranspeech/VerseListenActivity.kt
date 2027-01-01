package expo.modules.quranspeech

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.transition.TransitionManager
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Button
import android.widget.TextView

/** Verse Shazam over whatever is on the screen, opened by its Quick Settings tile; the app itself isn't started. */
class VerseListenActivity : Activity() {
  private lateinit var data: VerseTileData
  private lateinit var globe: GlobeView
  private var listener: VerseListener? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    data = VerseTileData.read(this) ?: return finish()
    setContentView(R.layout.verse_listen)
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

    globe = findViewById(R.id.verse_listen_globe)
    globe.voice = { listener?.level ?: 0f }
    globe.setOnClickListener { listener?.finish() }
    globe.contentDescription = data.text("stop")
    findViewById<View>(R.id.verse_listen_close).apply {
      contentDescription = data.text("close")
      setOnClickListener { finish() }
    }
    findViewById<Button>(R.id.verse_listen_again).apply {
      text = data.text("again")
      setOnClickListener { listen() }
    }
    findViewById<Button>(R.id.verse_listen_open).text = data.text("open")
    setFont(R.id.verse_listen_arabic, "widget_arabic")
    setFont(R.id.verse_listen_place, "widget_meal")
    setFont(R.id.verse_listen_meal, "widget_meal")

    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) listen()
    else requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 0)
  }

  override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, results: IntArray) {
    super.onRequestPermissionsResult(requestCode, permissions, results)
    if (results.firstOrNull() == PackageManager.PERMISSION_GRANTED) listen() else finish()
  }

  /** The microphone is only for while this is on the screen. */
  override fun onStop() {
    super.onStop()
    finish()
  }

  override fun onDestroy() {
    listener?.close()
    listener = null
    super.onDestroy()
  }

  /** The fonts come with the widgets (modules/prayer-notification), whose resources this module can't name. */
  private fun setFont(view: Int, name: String) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val font = resources.getIdentifier(name, "font", packageName)
    if (font != 0) findViewById<TextView>(view).typeface = Typeface.create(resources.getFont(font), Typeface.NORMAL)
  }

  private fun listen() {
    show(GlobeView.Mode.LISTENING, "listening")
    val current = listener ?: VerseListener(data, { show(GlobeView.Mode.SEARCHING, "searching") }, ::showResult).also { listener = it }
    current.start()
  }

  private fun showResult(result: VerseListener.Result) = when (result) {
    is VerseListener.Result.Found -> showVerses(result)
    VerseListener.Result.NotFound -> show(GlobeView.Mode.NOTHING, "notFound")
    is VerseListener.Result.Failed -> {
      Log.w("VerseListenActivity", "Listening failed", result.error)
      show(GlobeView.Mode.NOTHING, "failed")
    }
  }

  private fun show(mode: GlobeView.Mode, text: String?) {
    TransitionManager.beginDelayedTransition(findViewById<ViewGroup>(R.id.verse_listen_root))
    val found = mode == GlobeView.Mode.FOUND
    val over = found || mode == GlobeView.Mode.NOTHING
    globe.mode = mode
    globe.isClickable = mode == GlobeView.Mode.LISTENING
    globe.layoutParams = globe.layoutParams.apply {
      height = resources.getDimensionPixelSize(if (found) R.dimen.verse_listen_globe_found else R.dimen.verse_listen_globe)
    }
    findViewById<TextView>(R.id.verse_listen_status).apply {
      this.text = text?.let(data::text)
      visibility = if (text == null) View.GONE else View.VISIBLE
    }
    findViewById<View>(R.id.verse_listen_result).visibility = if (found) View.VISIBLE else View.GONE
    findViewById<View>(R.id.verse_listen_buttons).visibility = if (over) View.VISIBLE else View.GONE
    findViewById<View>(R.id.verse_listen_open).visibility = if (found) View.VISIBLE else View.GONE
  }

  private fun showVerses(found: VerseListener.Result.Found) {
    val first = found.verses.first()
    val last = found.verses.last()
    val numbers = if (first === last) "${first.number}" else "${first.number}–${last.number}"
    findViewById<TextView>(R.id.verse_listen_place).text = getString(R.string.verse_listen_place, data.surahName(first.surah), numbers)
    findViewById<TextView>(R.id.verse_listen_arabic).text = found.verses.joinToString(" ") { it.arabic }
    findViewById<TextView>(R.id.verse_listen_meal).text = found.verses.joinToString(" ") { it.meal }
    findViewById<TextView>(R.id.verse_listen_others).apply {
      text = data.text("others").replace("{{count}}", "${found.places - 1}")
      visibility = if (found.places > 1) View.VISIBLE else View.GONE
    }
    findViewById<View>(R.id.verse_listen_open).setOnClickListener {
      openAppIntent(this, "surah/${first.surah}/verse/${first.number}")?.let { intent -> startActivity(intent) }
      finish()
    }
    show(GlobeView.Mode.FOUND, null)
  }
}

/** Opens one of the app's pages by its address (parseUrl in src/navigation/AppNavigator.tsx). */
internal fun openAppIntent(context: Context, path: String): Intent? =
  context.packageManager.getLaunchIntentForPackage(context.packageName)?.component?.let {
    Intent(Intent.ACTION_VIEW, Uri.parse("kuran360://$path")).setComponent(it).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
  }
