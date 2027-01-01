package expo.modules.quranspeech

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Intent
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService

/** The Verse Shazam tile in Quick Settings: listens over the current app, or opens the app's page to download what is missing */
class VerseFinderTile : TileService() {
  override fun onStartListening() {
    // A tile is drawn as unavailable until it is given a state
    qsTile?.apply { state = Tile.STATE_INACTIVE }?.updateTile()
  }

  override fun onClick() {
    if (isLocked) unlockAndRun { open() } else open()
  }

  // Android 14 takes only a PendingIntent, and it has that overload since then
  @SuppressLint("StartActivityAndCollapseDeprecated")
  private fun open() {
    val intent = if (VerseTileData.read(this) != null) {
      Intent(this, VerseListenActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    } else {
      openAppIntent(this, "verse-finder/listen") ?: return
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      startActivityAndCollapse(PendingIntent.getActivity(this, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
    } else {
      @Suppress("DEPRECATION")
      startActivityAndCollapse(intent)
    }
  }
}
