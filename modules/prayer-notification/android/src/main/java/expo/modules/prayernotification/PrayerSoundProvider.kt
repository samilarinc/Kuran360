package expo.modules.prayernotification

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.content.pm.ApplicationInfo
import android.database.Cursor
import android.net.Uri
import android.os.Binder
import android.os.ParcelFileDescriptor
import android.os.Process
import java.io.File
import java.io.FileNotFoundException

/**
 * Serves the user's own alert sounds (filesDir/prayer_sounds) to the system, which plays
 * notification sounds from its own process and can't open the app's files directly. Read only,
 * only files in that folder, and only for the app itself and the system.
 */
class PrayerSoundProvider : ContentProvider() {
  override fun onCreate() = true

  override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
    val context = context ?: throw FileNotFoundException()
    if (!mayRead(context, Binder.getCallingUid())) throw FileNotFoundException()
    val name = uri.lastPathSegment ?: throw FileNotFoundException()
    val file = soundFile(context, name)
    if (!file.isFile) throw FileNotFoundException(name)
    return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
  }

  /** The app, system processes and preinstalled system apps (SystemUI plays the notification sounds) */
  private fun mayRead(context: Context, uid: Int): Boolean {
    // Below the first app id are the system's own processes, for every user on the device
    if (uid == Process.myUid() || uid % PER_USER_RANGE < Process.FIRST_APPLICATION_UID) return true
    val packages = context.packageManager.getPackagesForUid(uid) ?: return false
    return packages.any { name ->
      runCatching { context.packageManager.getApplicationInfo(name, 0).flags and ApplicationInfo.FLAG_SYSTEM != 0 }.getOrDefault(false)
    }
  }

  override fun getType(uri: Uri) = "audio/*"

  override fun query(uri: Uri, projection: Array<out String>?, selection: String?, selectionArgs: Array<out String>?, sortOrder: String?): Cursor? = null

  override fun insert(uri: Uri, values: ContentValues?): Uri? = null

  override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?) = 0

  override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?) = 0

  companion object {
    private const val PER_USER_RANGE = 100_000

    fun soundsDir(context: Context) = File(context.filesDir, "prayer_sounds")

    /** `name` without any path, so nothing outside the folder can be reached */
    fun soundFile(context: Context, name: String) = File(soundsDir(context), File(name).name)

    fun uri(context: Context, name: String): Uri = Uri.parse("content://${context.packageName}.prayersounds/${Uri.encode(File(name).name)}")
  }
}
