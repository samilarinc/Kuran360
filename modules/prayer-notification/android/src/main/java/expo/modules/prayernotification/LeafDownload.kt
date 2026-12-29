package expo.modules.prayernotification

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.net.ConnectivityManager
import android.util.Log
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import org.json.JSONObject

private const val TAG = "LeafDownload"
private const val JOB_DAILY = 3601
private const val JOB_NOW = 3602
private const val HALF_DAY_MS = 12 * 60 * 60 * 1000L
/** On mobile data only the next days are fetched, the rest waits for Wi-Fi */
internal const val METERED_DAYS = 7
private const val TIMEOUT_MS = 15_000
private const val MAX_FILE_BYTES = 2_000_000

/**
 * Fetches the calendar leaves drawn by server/calendar-leaf/draw_leaves.py: twice a day while a leaf
 * widget is on the home screen, and at once when a leaf it needs is missing. Only pictures whose hash
 * changed are fetched, for the chosen style and the widget sizes in use (today's for every size).
 */
class LeafDownload : JobService() {
  @Volatile private var stopped = false

  override fun onStartJob(params: JobParameters): Boolean {
    Thread {
      val done = try {
        fetch()
        true
      } catch (e: Exception) {
        Log.w(TAG, "Calendar leaves not fetched", e)
        false
      }
      jobFinished(params, !done && !stopped)
    }.start()
    return true
  }

  override fun onStopJob(params: JobParameters): Boolean {
    stopped = true
    return true
  }

  private fun fetch() = synchronized(LeafDownload::class.java) {
    val base = LeafStore.baseUrl(this)
    val indexBytes = get("$base/index.json")
    val index = LeafIndex(JSONObject(String(indexBytes)))
    val views = CalendarLeaf.viewsInUse(this)
    val style = LeafStore.style(this)
    val dir = LeafStore.dir(this).apply { mkdirs() }
    val metered = (getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager).isActiveNetworkMetered
    val stored = LeafStore.index(this)
    val firstTime = views.any { LeafStore.picture(this, stored, CalendarLeaf.today(), style, LeafTheme.LIGHT, it) == null }
    val days = index.days.filter { it >= CalendarLeaf.today() }.let { if (metered) it.take(METERED_DAYS) else it }
    for ((i, day) in days.withIndex()) {
      // Today's in every size: a resized widget has its picture at once
      for (theme in LeafTheme.entries) for (view in if (i == 0) LeafView.entries else views) {
        if (stopped) return
        val name = LeafStore.pictureName(day, style, theme, view)
        val hash = index.files[name] ?: continue
        val file = File(dir, "$name.$hash.webp")
        if (file.exists()) continue
        val bytes = get("$base/$name.webp?$hash")
        // The site answers a missing file with its home page, and a nightly redraw may be halfway
        if (sha256(bytes) != hash) throw IOException("$name isn't the picture in the index")
        val part = File(dir, "$name.part")
        part.writeBytes(bytes)
        if (!part.renameTo(file)) throw IOException("Can't store $name")
      }
      // A new widget or style shows today's leaf without waiting for the month
      if (firstTime && i == 0) {
        LeafStore.saveIndex(this, indexBytes)
        PrayerWidgets.updateAll(this)
      }
    }
    LeafStore.saveIndex(this, indexBytes)
    val keep = index.files.mapTo(HashSet()) { (name, hash) -> "$name.$hash.webp" }
    dir.listFiles()?.forEach { if (it.name != LeafStore.INDEX_FILE && it.name !in keep) it.delete() }
    PrayerWidgets.updateAll(this)
  }

  private fun get(url: String): ByteArray {
    val connection = URL(url).openConnection() as HttpURLConnection
    connection.connectTimeout = TIMEOUT_MS
    connection.readTimeout = TIMEOUT_MS
    connection.useCaches = false
    try {
      if (connection.responseCode != 200) throw IOException("${connection.responseCode} for $url")
      val bytes = connection.inputStream.use { input ->
        val out = java.io.ByteArrayOutputStream()
        val buffer = ByteArray(16 * 1024)
        while (true) {
          val read = input.read(buffer)
          if (read < 0) break
          out.write(buffer, 0, read)
          if (out.size() > MAX_FILE_BYTES) throw IOException("Too large: $url")
        }
        out.toByteArray()
      }
      return bytes
    } finally {
      connection.disconnect()
    }
  }

  private fun sha256(bytes: ByteArray) =
    MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }.take(16)

  companion object {
    fun schedule(context: Context, now: Boolean) {
      val scheduler = scheduler(context)
      val pending = scheduler.allPendingJobs.map { it.id }
      val service = ComponentName(context, LeafDownload::class.java)
      if (JOB_DAILY !in pending) {
        scheduler.schedule(
          JobInfo.Builder(JOB_DAILY, service)
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
            .setPeriodic(HALF_DAY_MS)
            .setPersisted(true)
            .build(),
        )
      }
      if (now && JOB_NOW !in pending) {
        scheduler.schedule(JobInfo.Builder(JOB_NOW, service).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build())
      }
    }

    fun cancel(context: Context) {
      scheduler(context).cancel(JOB_DAILY)
      scheduler(context).cancel(JOB_NOW)
    }

    private fun scheduler(context: Context) = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler
  }
}
