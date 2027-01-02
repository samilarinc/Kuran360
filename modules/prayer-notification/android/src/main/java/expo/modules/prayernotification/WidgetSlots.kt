package expo.modules.prayernotification

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.util.Log
import android.util.SizeF
import android.util.TypedValue
import android.view.Gravity
import android.widget.RemoteViews
import kotlin.math.roundToInt
import kotlin.math.sqrt
import org.json.JSONObject

const val ACTION_SLOT_TAP = "expo.modules.prayernotification.SLOT_TAP"

private const val TAG = "WidgetSlots"
private const val PREFS = "widget_slots"
private const val KEY_DESIGNS = "designs"
private const val KEY_DATA = "data"
/** + the widget's id */
private const val KEY_DESIGN = "design_"
private const val KEY_VARIABLES = "variables_"
/** + the slot's code: the design waiting for the widget the user was asked to add, and since when */
private const val KEY_PINNED = "pinned_"
private const val KEY_PINNED_AT = "pinned_at_"
/** Asked longer ago, the user said no; a widget added later gets the first design */
private const val PIN_WAIT_MS = 5 * 60_000L

private const val EXTRA_WIDGET = "widget"
private const val EXTRA_DESIGN = "design"
private const val EXTRA_TAPS = "taps"

/** Countdowns and tap areas a widget may hold */
private const val MAX_LIVE = 30

/** Resizable widgets without a look of their own: 2x2, 4x2, 2x4 and 4x4 by default (see WidgetSlots) */
class SmallSlotWidget : SlotWidgetProvider()

class WideSlotWidget : SlotWidgetProvider()

class TallSlotWidget : SlotWidgetProvider()

class LargeSlotWidget : SlotWidgetProvider()

open class SlotWidgetProvider : PrayerWidgetProvider() {
  override fun onDeleted(context: Context, ids: IntArray) = WidgetSlots.forget(context, ids)
}

/**
 * The widget slots: blank widgets that show designs sent by JS (src/services/widgetSlots.ts), so a new design needs no
 * new app, only a new drawing ability does (SLOT_ENGINE). A design is drawn to a picture for light and one for dark
 * (SlotPainter); its countdowns and tap areas are views over it. Each widget keeps its design and its variables, which
 * its taps can change. Without a design it can draw, a widget is a plain panel that opens the app.
 */
internal object WidgetSlots {
  private val PROVIDERS = mapOf(
    Slot.SMALL to SmallSlotWidget::class.java,
    Slot.WIDE to WideSlotWidget::class.java,
    Slot.TALL to TallSlotWidget::class.java,
    Slot.LARGE to LargeSlotWidget::class.java,
  )

  /** In dp, until the launcher tells a widget's size */
  private val DEFAULT_SIZES = mapOf(Slot.SMALL to (160f to 160f), Slot.WIDE to (330f to 160f), Slot.TALL to (160f to 330f), Slot.LARGE to (330f to 330f))

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  /** The slot widgets on the home screen */
  fun placed(context: Context): Map<Int, Slot> {
    val manager = AppWidgetManager.getInstance(context)
    return PROVIDERS.entries.flatMap { (slot, provider) -> manager.getAppWidgetIds(ComponentName(context, provider)).map { it to slot } }.toMap()
  }

  /** Returns the ids of the designs this build can draw; throws on unreadable data, before it replaces the stored one */
  fun save(context: Context, designsJson: String, dataJson: String): List<String> {
    val designs = SlotParser.designs(designsJson)
    SlotData.parse(dataJson)
    for ((slot, provider) in PROVIDERS) if (designs.any { slot in it.views }) offer(context, provider)
    val prefs = prefs(context)
    if (designsJson != prefs.getString(KEY_DESIGNS, null) || dataJson != prefs.getString(KEY_DATA, null)) {
      synchronized(this) { prefs.edit().putString(KEY_DESIGNS, designsJson).putString(KEY_DATA, dataJson).apply() }
      PrayerWidgets.updateAll(context)
    }
    return designs.map { it.id }
  }

  private fun designs(context: Context): List<SlotDesign> = try {
    prefs(context).getString(KEY_DESIGNS, null)?.let(SlotParser::designs).orEmpty()
  } catch (e: Exception) {
    Log.w(TAG, "Unreadable designs", e)
    emptyList()
  }

  private fun data(context: Context): SlotData = try {
    prefs(context).getString(KEY_DATA, null)?.let(SlotData::parse) ?: SlotData.NONE
  } catch (e: Exception) {
    Log.w(TAG, "Unreadable values", e)
    SlotData.NONE
  }

  fun list(context: Context): List<Map<String, Any>> {
    val manager = AppWidgetManager.getInstance(context)
    return placed(context).map { (id, slot) ->
      val (width, height) = PrayerWidgets.widgetSizeDp(manager, id)
      mapOf("id" to id, "slot" to slot.code, "design" to prefs(context).getString(KEY_DESIGN + id, null).orEmpty(), "width" to width.toDouble(), "height" to height.toDouble())
    }
  }

  fun setDesign(context: Context, id: Int, design: String) {
    if (id !in placed(context)) return
    synchronized(this) { prefs(context).edit().putString(KEY_DESIGN + id, design).remove(KEY_VARIABLES + id).apply() }
    redraw(context, id)
  }

  fun variables(context: Context, id: Int): Map<String, Long> = try {
    prefs(context).getString(KEY_VARIABLES + id, null)?.let { JSONObject(it) }?.let { v -> v.keys().asSequence().associateWith { v.getLong(it) } }.orEmpty()
  } catch (e: Exception) {
    emptyMap()
  }

  /** Changes the named ones and leaves the rest */
  fun setVariables(context: Context, id: Int, variables: Map<String, Long>) {
    if (id !in placed(context)) return
    synchronized(this) { storeVariables(context, id, variables(context, id) + variables) }
    redraw(context, id)
  }

  private fun storeVariables(context: Context, id: Int, variables: Map<String, Long>) =
    prefs(context).edit().putString(KEY_VARIABLES + id, JSONObject(variables).toString()).apply()

  fun forget(context: Context, ids: IntArray) {
    val edit = prefs(context).edit()
    for (id in ids) edit.remove(KEY_DESIGN + id).remove(KEY_VARIABLES + id)
    edit.apply()
  }

  /**
   * Asks the launcher to add a widget with this design. The design waits for the next new widget of its size: some
   * launchers never answer, and an answer with the widget's id would need a PendingIntent others can write to.
   */
  fun pin(context: Context, slotCode: String, designId: String): Boolean {
    val manager = AppWidgetManager.getInstance(context)
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || !manager.isRequestPinAppWidgetSupported) return false
    val slot = Slot.of(slotCode) ?: return false
    val design = designs(context).find { it.id == designId && slot in it.views } ?: return false
    val now = System.currentTimeMillis()
    val preview = Bundle().apply {
      val views = views(context, -1, slot, listOf(DEFAULT_SIZES.getValue(slot)), design, currentValues(context, now), data(context), now)
      putParcelable(AppWidgetManager.EXTRA_APPWIDGET_PREVIEW, views)
    }
    prefs(context).edit().putString(KEY_PINNED + slot.code, designId).putLong(KEY_PINNED_AT + slot.code, now).apply()
    return manager.requestPinAppWidget(ComponentName(context, PROVIDERS.getValue(slot)), preview, null)
  }

  /** The widget's design. A new widget takes the one waiting for it, or the first one for its size, and keeps it. */
  private fun designOf(context: Context, id: Int, slot: Slot, designs: List<SlotDesign>, now: Long): SlotDesign? {
    val prefs = prefs(context)
    val own = prefs.getString(KEY_DESIGN + id, null)
    if (own != null) return designs.find { it.id == own && slot in it.views }
    val pinned = prefs.getString(KEY_PINNED + slot.code, null).takeIf { now - prefs.getLong(KEY_PINNED_AT + slot.code, 0) in 0..PIN_WAIT_MS }
    val fitting = designs.filter { slot in it.views }
    val design = fitting.find { it.id == pinned } ?: fitting.firstOrNull() ?: return null
    prefs.edit().putString(KEY_DESIGN + id, design.id).remove(KEY_PINNED + slot.code).remove(KEY_PINNED_AT + slot.code).apply()
    return design
  }

  /** Called with every widget update; returns when the designs' own values change next, null when they don't. */
  fun update(context: Context, builtIn: Map<String, String>, now: Long): Long? = synchronized(this) {
    val designs = designs(context)
    val data = data(context)
    val countdowns = placed(context).mapNotNull { (id, slot) -> draw(context, id, slot, designs, builtIn, data, now) }
    (countdowns + listOfNotNull(data.nextChange(now))).minOrNull()
  }

  private fun currentValues(context: Context, now: Long): Map<String, String> {
    val config = PrayerWidgets.loadData(context)
    return PrayerWidgets.slotValues(context, config, config?.let { PrayerNotifier.computeState(it, now) }, now)
  }

  /** One widget alone, after a tap or a change from the app */
  private fun redraw(context: Context, id: Int) = synchronized(this) {
    val now = System.currentTimeMillis()
    val slot = placed(context)[id] ?: return@synchronized
    draw(context, id, slot, designs(context), currentValues(context, now), data(context), now)
  }

  /** Returns when the widget's first countdown ends */
  private fun draw(context: Context, id: Int, slot: Slot, designs: List<SlotDesign>, builtIn: Map<String, String>, data: SlotData, now: Long): Long? {
    val manager = AppWidgetManager.getInstance(context)
    try {
      val design = designOf(context, id, slot, designs, now)
      if (design != null) {
        manager.updateAppWidget(id, views(context, id, slot, sizes(manager, id, slot), design, builtIn, data, now))
        return countdownEnds(design.views.getValue(slot).root, values(context, id, design, builtIn, data, now)).filter { it > now }.minOrNull()
      }
    } catch (e: Exception) {
      Log.w(TAG, "Widget $id not drawn", e)
    } catch (e: OutOfMemoryError) {
      Log.w(TAG, "Widget $id too large", e)
    }
    manager.updateAppWidget(id, plain(context))
    return null
  }

  private fun countdownEnds(node: SlotNode, values: SlotValues): List<Long> =
    if (!values.shows(node)) emptyList()
    else node.children.flatMap { countdownEnds(it, values) } + listOfNotNull(if (node.type == NodeType.COUNTDOWN) values.text(node.to).toLongOrNull() else null)

  private fun values(context: Context, id: Int, design: SlotDesign, builtIn: Map<String, String>, data: SlotData, now: Long) =
    SlotValues(builtIn + data.at(now) + (design.variables + variables(context, id)).mapValues { it.value.toString() })

  private fun plain(context: Context) = RemoteViews(context.packageName, R.layout.widget_slot_plain).apply {
    setTextViewText(R.id.slot_name, context.applicationInfo.loadLabel(context.packageManager))
    setOnClickPendingIntent(R.id.slot_root, PrayerWidgets.openAppIntent(context, ""))
  }

  /** The sizes in dp the launcher may show the widget in: portrait first, and landscape where the two differ */
  private fun sizes(manager: AppWidgetManager, id: Int, slot: Slot): List<Pair<Float, Float>> {
    val options = manager.getAppWidgetOptions(id)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      @Suppress("DEPRECATION")
      val told = options.getParcelableArrayList<SizeF>(AppWidgetManager.OPTION_APPWIDGET_SIZES)
      val sizes = told.orEmpty().filter { it.width > 0f && it.height > 0f }.map { it.width to it.height }.distinct()
      if (sizes.isNotEmpty()) return sizes.take(2)
    }
    val portrait = PrayerWidgets.widgetSizeDp(manager, id)
    if (portrait.first <= 0f || portrait.second <= 0f) return listOf(DEFAULT_SIZES.getValue(slot))
    val landscape = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH).toFloat() to options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT).toFloat()
    return listOf(portrait, landscape).filter { it.first > 0f && it.second > 0f }.distinct()
  }

  private fun views(
    context: Context, id: Int, slot: Slot, sizes: List<Pair<Float, Float>>, design: SlotDesign, builtIn: Map<String, String>, data: SlotData, now: Long,
  ): RemoteViews {
    val values = values(context, id, design, builtIn, data, now)
    val all = sizes.map { it to views(context, id, design, design.views.getValue(slot), it, sizes.size, values, now) }
    return when {
      all.size == 1 -> all[0].second
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> RemoteViews(all.associate { (size, views) -> SizeF(size.first, size.second) to views })
      else -> RemoteViews(all[1].second, all[0].second)
    }
  }

  private fun views(
    context: Context, id: Int, design: SlotDesign, view: SlotView, size: Pair<Float, Float>, sizeCount: Int, values: SlotValues, now: Long,
  ): RemoteViews {
    val (widthDp, heightDp) = size
    val metrics = context.resources.displayMetrics
    // The design grows with the widget and gets the room left over in one direction
    val zoom = view.base?.let { minOf(widthDp / it.first, heightDp / it.second) } ?: 1f
    // A widget may hold pictures of 1.5 screens in all, and it holds two for each size
    val most = sqrt(0.6f / sizeCount * metrics.widthPixels * metrics.heightPixels / (widthDp * heightDp))
    val pixels = minOf(metrics.density, most)
    val painter = SlotPainter(context, values, zoom * pixels)
    val frames = SlotLayout(values, painter).place(view.root, widthDp / zoom, heightDp / zoom)
    return RemoteViews(context.packageName, R.layout.widget_slot).apply {
      val description = values.text(design.description)
      for ((image, dark) in listOf(R.id.slot_light to false, R.id.slot_dark to true)) {
        setImageViewBitmap(image, painter.draw(frames, (widthDp * pixels).roundToInt().coerceAtLeast(1), (heightDp * pixels).roundToInt().coerceAtLeast(1), dark))
        setContentDescription(image, description)
      }
      setOnClickPendingIntent(R.id.slot_open, PrayerWidgets.openAppIntent(context, values.path(design.path)))
      removeAllViews(R.id.slot_live)
      // Screen pixels per unit: the views over the picture aren't held to its budget
      val unit = zoom * metrics.density
      frames.filter { it.node.type == NodeType.COUNTDOWN || it.node.taps.isNotEmpty() }.take(MAX_LIVE).forEachIndexed { index, frame ->
        if (frame.node.type == NodeType.COUNTDOWN) countdown(context, painter, frame, size, unit, values, now)?.let { addView(R.id.slot_live, it) }
        if (frame.node.taps.isNotEmpty()) addView(R.id.slot_live, tapArea(context, id, index, design, frame, size, unit, values))
      }
    }
  }

  /** Padding that leaves a view filling the widget only the frame's place */
  private fun RemoteViews.place(viewId: Int, context: Context, size: Pair<Float, Float>, unit: Float, left: Float, top: Float, right: Float, bottom: Float) {
    val density = context.resources.displayMetrics.density
    setViewPadding(
      viewId,
      (left * unit).roundToInt().coerceAtLeast(0),
      (top * unit).roundToInt().coerceAtLeast(0),
      (size.first * density - right * unit).roundToInt().coerceAtLeast(0),
      (size.second * density - bottom * unit).roundToInt().coerceAtLeast(0),
    )
  }

  private fun countdown(context: Context, painter: SlotPainter, frame: SlotFrame, size: Pair<Float, Float>, unit: Float, values: SlotValues, now: Long): RemoteViews? {
    val node = frame.node
    val at = values.text(node.to).toLongOrNull()?.takeIf { it > now } ?: return null
    return RemoteViews(context.packageName, R.layout.widget_slot_countdown).apply {
      // Only a pixel's worth of room on the sides could cut the last digit, so the text is free to the widget's edge there
      val (left, right) = frame.x + node.pad.left to frame.x + frame.width - node.pad.right
      val end = size.first * context.resources.displayMetrics.density / unit
      when (node.alignX) {
        SlotAlign.END -> place(R.id.slot_countdown, context, size, unit, 0f, frame.y + node.pad.top, right, frame.y + frame.height - node.pad.bottom)
        SlotAlign.CENTER -> place(R.id.slot_countdown, context, size, unit, left - 2, frame.y + node.pad.top, right + 2, frame.y + frame.height - node.pad.bottom)
        else -> place(R.id.slot_countdown, context, size, unit, left, frame.y + node.pad.top, end, frame.y + frame.height - node.pad.bottom)
      }
      val across = when (node.alignX) {
        SlotAlign.END -> Gravity.RIGHT
        SlotAlign.CENTER -> Gravity.CENTER_HORIZONTAL
        else -> Gravity.LEFT
      }
      setInt(R.id.slot_countdown, "setGravity", across or Gravity.CENTER_VERTICAL)
      val textSize = painter.countdownSize(frame) * unit
      for ((view, color) in listOf(R.id.slot_countdown_light to node.color.light, R.id.slot_countdown_dark to node.color.dark)) {
        setChronometer(view, SystemClock.elapsedRealtime() + (at - now), null, true)
        setChronometerCountDown(view, true)
        setTextViewTextSize(view, TypedValue.COMPLEX_UNIT_PX, textSize)
        setTextColor(view, color)
      }
    }
  }

  private fun tapArea(
    context: Context, id: Int, index: Int, design: SlotDesign, frame: SlotFrame, size: Pair<Float, Float>, unit: Float, values: SlotValues,
  ) = RemoteViews(context.packageName, R.layout.widget_slot_tap).apply {
    place(R.id.slot_tap, context, size, unit, frame.x, frame.y, frame.x + frame.width, frame.y + frame.height)
    val taps = frame.node.taps
    val open = taps.firstNotNullOfOrNull { it as? SlotTap.Open }
    setOnClickPendingIntent(R.id.slot_tap_area, if (open != null) PrayerWidgets.openAppIntent(context, values.path(open.path)) else changeIntent(context, id, index, design, taps))
    values.text(frame.node.description).takeIf { it.isNotEmpty() }?.let { setContentDescription(R.id.slot_tap_area, it) }
  }

  private fun changeIntent(context: Context, id: Int, index: Int, design: SlotDesign, taps: List<SlotTap>): PendingIntent {
    val intent = Intent(context, PrayerAlarmReceiver::class.java)
      .setAction(ACTION_SLOT_TAP)
      // Extras don't tell PendingIntents apart, the address does: one for each tap area of each widget
      .setData(Uri.parse("slot:$id/$index"))
      .putExtra(EXTRA_WIDGET, id)
      .putExtra(EXTRA_DESIGN, design.id)
      .putExtra(EXTRA_TAPS, SlotParser.write(taps))
      .addFlags(Intent.FLAG_RECEIVER_FOREGROUND)
    return PendingIntent.getBroadcast(context, 7, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  /** A tap that changes variables. Only this app's own PendingIntents get here: the receiver isn't exported. */
  fun onTap(context: Context, intent: Intent) {
    val id = intent.getIntExtra(EXTRA_WIDGET, -1)
    try {
      val taps = SlotParser.read(intent.getStringExtra(EXTRA_TAPS) ?: return)
      synchronized(this) {
        val own = prefs(context).getString(KEY_DESIGN + id, null)
        // The widget was given another design since it was drawn
        if (own == null || own != intent.getStringExtra(EXTRA_DESIGN)) return
        val first = designs(context).find { it.id == own }?.variables.orEmpty()
        storeVariables(context, id, changedVariables(variables(context, id), first, taps))
      }
    } catch (e: Exception) {
      Log.w(TAG, "Unreadable tap", e)
      return
    }
    redraw(context, id)
  }
}
