package __PACKAGE__

import android.database.sqlite.SQLiteDatabase
import android.graphics.Color
import android.graphics.Typeface
import android.os.Handler
import android.os.Looper
import android.service.dreams.DreamService
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlin.random.Random

/**
 * Android TV screen saver: a dark screen with a random verse, the time and the countdown to the next prayer.
 * The content drifts to a new place every so often so nothing stays lit in one spot (burn-in).
 * Verses come from the app's own quran.db; prayer times from files/dream_data.json, which the app writes.
 */
class KuranDreamService : DreamService() {
    private val handler = Handler(Looper.getMainLooper())
    private lateinit var root: FrameLayout
    private lateinit var content: LinearLayout
    private lateinit var arabic: TextView
    private lateinit var meal: TextView
    private lateinit var reference: TextView
    private lateinit var remaining: TextView
    private lateinit var clock: TextView
    private var data: JSONObject? = null

    private val tick = object : Runnable {
        override fun run() {
            updatePrayerInfo()
            handler.postDelayed(this, 1000)
        }
    }
    private val drift = object : Runnable {
        override fun run() {
            moveContent()
            handler.postDelayed(this, DRIFT_MS)
        }
    }
    private val refreshVerse = object : Runnable {
        override fun run() {
            content.animate().alpha(0f).setDuration(1500).withEndAction {
                showVerse()
                content.animate().alpha(1f).setDuration(1500).start()
            }.start()
            handler.postDelayed(this, VERSE_MS)
        }
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        isInteractive = false
        isFullscreen = true
        data = readData()
        buildViews()
        setContentView(root)
    }

    override fun onDreamingStarted() {
        super.onDreamingStarted()
        showVerse()
        handler.post(tick)
        handler.postDelayed(drift, DRIFT_MS)
        handler.postDelayed(refreshVerse, VERSE_MS)
    }

    override fun onDreamingStopped() {
        handler.removeCallbacksAndMessages(null)
        super.onDreamingStopped()
    }

    private fun text(size: Float, color: Int, typeface: Typeface? = null) = TextView(this).apply {
        setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
        setTextColor(color)
        gravity = Gravity.CENTER
        if (typeface != null) this.typeface = typeface
    }

    private fun buildViews() {
        val amiri = try { Typeface.createFromAsset(assets, "fonts/Amiri_400Regular.ttf") } catch (e: Exception) { Typeface.DEFAULT }
        val dim = Color.rgb(205, 205, 200)
        val gold = Color.rgb(176, 148, 82)
        arabic = text(30f, Color.rgb(225, 225, 220), amiri).apply {
            textDirection = View.TEXT_DIRECTION_RTL
            setLineSpacing(0f, 1.3f)
        }
        meal = text(15f, dim).apply { setLineSpacing(0f, 1.15f) }
        reference = text(12f, gold)
        remaining = text(14f, gold)
        clock = text(34f, dim, Typeface.create("sans-serif-light", Typeface.NORMAL))
        val pad = { dp: Int -> (dp * resources.displayMetrics.density).toInt() }
        content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            addView(arabic)
            addView(meal, LinearLayout.LayoutParams(-2, -2).apply { topMargin = pad(14) })
            addView(reference, LinearLayout.LayoutParams(-2, -2).apply { topMargin = pad(8) })
            addView(clock, LinearLayout.LayoutParams(-2, -2).apply { topMargin = pad(36) })
            addView(remaining, LinearLayout.LayoutParams(-2, -2).apply { topMargin = pad(4) })
        }
        root = FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
            val width = (resources.displayMetrics.widthPixels * 0.62f).toInt()
            addView(content, FrameLayout.LayoutParams(width, -2, Gravity.CENTER))
        }
    }

    /** A new place within the room the content leaves on the screen */
    private fun moveContent() {
        val slackX = (root.width - content.width) / 2f
        val slackY = (root.height - content.height) / 2f
        if (slackX <= 0 || slackY <= 0) return
        content.animate()
            .translationX(Random.nextFloat() * 2 * slackX - slackX)
            .translationY(Random.nextFloat() * 2 * slackY - slackY)
            .setDuration(DRIFT_MS / 2)
            .start()
    }

    private fun readData(): JSONObject? = try {
        JSONObject(File(filesDir, "dream_data.json").readText())
    } catch (e: Exception) { null }

    private fun showVerse() {
        val verse = randomVerse()
        if (verse == null) {
            arabic.text = ""; meal.text = ""; reference.text = ""
            return
        }
        arabic.text = verse.arabic
        meal.text = verse.meal
        reference.text = verse.reference
    }

    private class Verse(val arabic: String, val meal: String, val reference: String)

    private fun randomVerse(): Verse? {
        val file = File(filesDir, "SQLite/quran.db")
        if (!file.exists()) return null
        return try {
            val db = SQLiteDatabase.openDatabase(file.path, null, SQLiteDatabase.OPEN_READONLY)
            db.use {
                it.rawQuery(
                    "SELECT surah_number, verse_number, arabic_text, word_translations, translations FROM verses " +
                        "WHERE length(arabic_text) < 180 ORDER BY RANDOM() LIMIT 8", null
                ).use { c ->
                    while (c.moveToNext()) {
                        val meal = pickMeal(c.getString(4)) ?: continue
                        val surah = c.getInt(0)
                        val name = data?.optJSONArray("surahs")?.optString(surah - 1).orEmpty().ifEmpty { "Sure $surah" }
                        return Verse(spaced(c.getString(2), c.getString(3)), meal, "$name, ${c.getInt(1)}")
                    }
                }
            }
            null
        } catch (e: Exception) { null }
    }

    /** The first meal that reads as a sentence (some Diyanet entries are shared by several verses: "2,3,4. ...") */
    private fun pickMeal(json: String?): String? {
        if (json == null) return null
        val all = JSONObject(json)
        val keys = all.keys().asSequence().toList().sortedBy { if (it.startsWith("Diyanet")) 0 else 1 }
        for (key in keys) {
            val text = all.optString(key)
            if (text.isNotBlank() && !Regex("^\\d+(,\\d+)*\\.").containsMatchIn(text)) return text
        }
        return null
    }

    /** The source text has no spaces between words; cut it at the listed words (same as the app's getSpacedArabicText) */
    private fun spaced(text: String, wordsJson: String?): String {
        if (text.contains(' ') || wordsJson == null) return text
        val words = try { JSONArray(wordsJson) } catch (e: Exception) { return text }
        val parts = mutableListOf<String>()
        var pos = 0
        for (i in 0 until words.length()) {
            val word = words.getJSONObject(i).optString("arabic")
            if (word.isEmpty()) continue
            val index = text.indexOf(word, pos)
            if (index < 0) continue
            val skipped = text.substring(pos, index).trim()
            parts.add(if (skipped.isNotEmpty()) "$skipped $word" else word)
            pos = index + word.length
        }
        val rest = text.substring(pos).trim()
        if (rest.isNotEmpty()) parts.add(rest)
        return parts.joinToString(" ")
    }

    private fun updatePrayerInfo() {
        val now = Date()
        clock.text = SimpleDateFormat("HH:mm", Locale.getDefault()).format(now)
        val next = nextPrayer(now)
        remaining.text = if (next == null) "" else {
            val seconds = ((next.second.time - now.time) / 1000).coerceAtLeast(0)
            val template = data?.optString("remaining").orEmpty().ifEmpty { "{{label}}" }
            template.replace("{{label}}", next.first) +
                String.format(Locale.US, "  %02d:%02d:%02d", seconds / 3600, seconds / 60 % 60, seconds % 60)
        }
    }

    /** Label and moment of the next prayer, counting into tomorrow's imsak after yatsı */
    private fun nextPrayer(now: Date): Pair<String, Date>? {
        val days = data?.optJSONObject("days") ?: return null
        val labels = data?.optJSONArray("labels") ?: return null
        val format = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        for (offset in 0..1) {
            val day = Calendar.getInstance().apply { time = now; add(Calendar.DAY_OF_YEAR, offset) }
            val times = days.optJSONArray(format.format(day.time)) ?: continue
            for (i in 0 until times.length()) {
                val (h, m) = times.getString(i).split(":").map { it.toInt() }
                val at = (day.clone() as Calendar).apply {
                    set(Calendar.HOUR_OF_DAY, h); set(Calendar.MINUTE, m); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
                }.time
                if (at.after(now)) return Pair(labels.optString(i), at)
            }
        }
        return null
    }

    private companion object {
        const val DRIFT_MS = 60_000L
        const val VERSE_MS = 10 * 60_000L
    }
}
