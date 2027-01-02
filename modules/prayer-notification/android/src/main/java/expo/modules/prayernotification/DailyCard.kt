package expo.modules.prayernotification

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.view.View
import android.widget.RemoteViews
import kotlin.math.abs
import kotlin.math.ln
import kotlin.math.sqrt

/** Turns on a widget or tile that is off in the manifest. Never taken back: that would remove the ones already placed. */
internal fun offer(context: Context, component: Class<*>) {
  val name = ComponentName(context, component)
  if (context.packageManager.getComponentEnabledSetting(name) == PackageManager.COMPONENT_ENABLED_STATE_ENABLED) return
  context.packageManager.setComponentEnabledSetting(name, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP)
}

/** Resizable: a picture that changes every day and opens a page of the app. */
class DailyCardWidget : PrayerWidgetProvider()

/**
 * The daily card widget. Its designs (CardDesign) are drawn on the server and fetched with the calendar leaves, so a
 * new design needs no new app. It is off in the manifest and joins the widget list once the server has a design.
 */
internal object DailyCard {
  fun widgetIds(context: Context): IntArray =
    AppWidgetManager.getInstance(context).getAppWidgetIds(ComponentName(context, DailyCardWidget::class.java))

  fun offer(context: Context) = offer(context, DailyCardWidget::class.java)

  private fun pictureName(card: CardDesign, day: String, theme: LeafTheme, size: String) = "$day-card-${card.id}-${theme.code}-$size"

  fun pictureNames(card: CardDesign, day: String) =
    LeafTheme.entries.flatMap { theme -> card.sizes.keys.map { pictureName(card, day, theme, it) } }

  fun update(context: Context, index: LeafIndex?) {
    val manager = AppWidgetManager.getInstance(context)
    val card = LeafStore.card(context, index)
    val day = CalendarLeaf.today()
    for (id in widgetIds(context)) {
      manager.updateAppWidget(id, RemoteViews(context.packageName, R.layout.widget_leaf).apply {
        for ((view, theme) in listOf(R.id.leaf_light to LeafTheme.LIGHT, R.id.leaf_dark to LeafTheme.DARK)) {
          setImageViewBitmap(view, picture(context, manager, id, index, card, day, theme) ?: CalendarLeaf.plainPicture(context, manager, id, index, theme))
          setContentDescription(view, CalendarLeaf.longDateToday())
        }
        setOnClickPendingIntent(R.id.leaf_turn, PrayerWidgets.openAppIntent(context, card?.tapPath(day).orEmpty()))
        setViewVisibility(R.id.leaf_put_back, View.GONE)
        setViewVisibility(R.id.leaf_tear, View.GONE)
      })
    }
  }

  private fun picture(context: Context, manager: AppWidgetManager, id: Int, index: LeafIndex?, card: CardDesign?, day: String, theme: LeafTheme): Bitmap? {
    if (card == null) return null
    val (width, height) = PrayerWidgets.widgetSizeDp(manager, id)
    val known = width > 0f && height > 0f
    // The size of the same shape; of those, the one drawn for about this width
    val (size, units) = card.sizes.entries.minBy { (_, s) ->
      if (known) abs(ln((width / height) / (s.first / s.second))) + 0.3f * abs(ln(width / s.first)) else -s.first * s.second
    }
    val file = LeafStore.file(context, index, pictureName(card, day, theme, size)) ?: return null
    val picture = BitmapFactory.decodeFile(file.path) ?: return null
    val metrics = context.resources.displayMetrics
    val fit = if (known) minOf(width / units.first, height / units.second) * metrics.density else metrics.density
    // A widget may hold pictures of 1.5 screens in all, and it holds two
    val most = sqrt(0.6f * metrics.widthPixels * metrics.heightPixels / (units.first * units.second))
    val scale = minOf(fit, most, picture.width / units.first)
    return Bitmap.createScaledBitmap(picture, (units.first * scale).toInt().coerceAtLeast(1), (units.second * scale).toInt().coerceAtLeast(1), true)
  }
}
