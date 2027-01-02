package expo.modules.prayernotification

import android.annotation.SuppressLint
import android.app.StatusBarManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import android.util.Log
import org.json.JSONArray

private const val TAG = "SlotTiles"
private const val PREFS = "slot_tiles"
private const val KEY_TILES = "tiles"
private const val ICON_PX = 96

internal class SlotTileData(val label: String, val icon: List<PathStep>, val path: String)

/** Blank Quick Settings tiles: what they say and open comes from JS, as with the widget slots */
internal object SlotTiles {
  private val TILES = listOf(FirstSlotTile::class.java, SecondSlotTile::class.java)

  fun save(context: Context, json: String) {
    val tiles = parse(json) // throws on bad data, before it replaces the stored one
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_TILES, json).apply()
    TILES.take(tiles.size).forEach { offer(context, it) }
  }

  private fun parse(json: String): List<SlotTileData> = JSONArray(json).let { a ->
    List(a.length()) { i ->
      val tile = a.getJSONObject(i)
      val path = tile.getString("path").also { require(it.matches(APP_PATH)) { "Bad path" } }
      SlotTileData(tile.getString("label"), SvgPath(tile.getString("icon")).steps(), path)
    }
  }

  fun tile(context: Context, index: Int): SlotTileData? = try {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_TILES, null)?.let(::parse)?.getOrNull(index)
  } catch (e: Exception) {
    Log.w(TAG, "Unreadable tiles", e)
    null
  }

  /** The system tints it; the path is drawn in a 24x24 box */
  fun icon(tile: SlotTileData): Icon {
    val bitmap = Bitmap.createBitmap(ICON_PX, ICON_PX, Bitmap.Config.ARGB_8888)
    Canvas(bitmap).apply {
      scale(ICON_PX / 24f, ICON_PX / 24f)
      drawPath(androidPath(tile.icon), Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE })
    }
    return Icon.createWithBitmap(bitmap)
  }

  fun request(context: Context, index: Int, done: (Boolean) -> Unit) {
    val tile = tile(context, index)
    val service = TILES.getOrNull(index)
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || tile == null || service == null) return done(false)
    context.getSystemService(StatusBarManager::class.java)
      .requestAddTileService(ComponentName(context, service), tile.label, icon(tile), context.mainExecutor) { result ->
        done(result == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ADDED || result == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ALREADY_ADDED)
      }
  }
}

class FirstSlotTile : SlotTileService(0)

class SecondSlotTile : SlotTileService(1)

open class SlotTileService(private val index: Int) : TileService() {
  override fun onStartListening() {
    val tile = qsTile ?: return
    SlotTiles.tile(this, index)?.let {
      tile.label = it.label
      tile.icon = SlotTiles.icon(it)
    }
    // A tile is drawn as unavailable until it is given a state
    tile.state = Tile.STATE_INACTIVE
    tile.updateTile()
  }

  override fun onClick() {
    if (isLocked) unlockAndRun { open() } else open()
  }

  // Android 14 takes only a PendingIntent, and it has that overload since then
  @SuppressLint("StartActivityAndCollapseDeprecated")
  private fun open() {
    val path = SlotTiles.tile(this, index)?.path.orEmpty()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      startActivityAndCollapse(PrayerWidgets.openAppIntent(this, path) ?: return)
    } else {
      val launch = packageManager.getLaunchIntentForPackage(packageName) ?: return
      @Suppress("DEPRECATION")
      startActivityAndCollapse(Intent(Intent.ACTION_VIEW, Uri.parse("kuran360://$path")).setComponent(launch.component).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
  }
}
