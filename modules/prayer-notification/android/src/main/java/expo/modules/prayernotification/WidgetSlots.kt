package expo.modules.prayernotification

import android.app.Activity
import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.util.SizeF
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.RemoteViews
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.roundToInt
import org.json.JSONObject

const val ACTION_SLOT_TAP = "expo.modules.prayernotification.SLOT_TAP"
const val ACTION_SLOT_REFRESH = "expo.modules.prayernotification.SLOT_REFRESH"

private const val TAG = "WidgetSlots"
private const val PREFS = "widget_slots"
private const val KEY_DESIGNS = "designs"
private const val KEY_DATA = "data"
/** + the widget's slot and id ("small_12"), its `key` below */
private const val KEY_DESIGN = "design_"
private const val KEY_VARIABLES = "variables_"
/** The day ("yyyy-MM-dd") the variables were last changed */
private const val KEY_VARIABLES_DAY = "variables_day_"
/** + the slot's code: the design waiting for the widget the user was asked to add, and since when */
private const val KEY_PINNED = "pinned_"
private const val KEY_PINNED_AT = "pinned_at_"
/** Asked longer ago, the user said no; a widget added later gets the first design */
private const val PIN_WAIT_MS = 5 * 60_000L

private const val EXTRA_ID = "id"
private const val EXTRA_SLOT = "slot"
private const val EXTRA_DESIGN = "design"
private const val EXTRA_TAPS = "taps"
internal const val EXTRA_PATH = "path"

/** Countdowns and clocks a widget may hold */
private const val MAX_LIVE = 30
/** The tap areas of widget_slot.xml: the view that places one and the one that is tapped */
private val TAP_IDS = listOf(
  R.id.slot_tap_0 to R.id.slot_tap_area_0,
  R.id.slot_tap_1 to R.id.slot_tap_area_1,
  R.id.slot_tap_2 to R.id.slot_tap_area_2,
  R.id.slot_tap_3 to R.id.slot_tap_area_3,
  R.id.slot_tap_4 to R.id.slot_tap_area_4,
  R.id.slot_tap_5 to R.id.slot_tap_area_5,
  R.id.slot_tap_6 to R.id.slot_tap_area_6,
  R.id.slot_tap_7 to R.id.slot_tap_area_7,
  R.id.slot_tap_8 to R.id.slot_tap_area_8,
  R.id.slot_tap_9 to R.id.slot_tap_area_9,
  R.id.slot_tap_10 to R.id.slot_tap_area_10,
  R.id.slot_tap_11 to R.id.slot_tap_area_11,
  R.id.slot_tap_12 to R.id.slot_tap_area_12,
  R.id.slot_tap_13 to R.id.slot_tap_area_13,
  R.id.slot_tap_14 to R.id.slot_tap_area_14,
  R.id.slot_tap_15 to R.id.slot_tap_area_15,
)
/** Sizes a widget is drawn in: a foldable asks for both ways up on both screens */
private const val MAX_SIZES = 6
/** How often a design that shows the time passing (`{now}`) is drawn again; the alarm is inexact and doesn't wake the phone */
private const val NOW_REFRESH_MS = 15 * 60_000L
/** The next tap isn't delivered before the last one is done with, so a slow drawing goes on without it */
private const val TAP_HOLD_MS = 100L
/** Stands for every widget in the queue */
private const val ALL = -1

/** Resizable widgets without a look of their own: 2x2, 4x2, 2x4 and 4x4 by default (see WidgetSlots) */
class SmallSlotWidget : SlotWidgetProvider(Slot.SMALL)

class WideSlotWidget : SlotWidgetProvider(Slot.WIDE)

class TallSlotWidget : SlotWidgetProvider(Slot.TALL)

class LargeSlotWidget : SlotWidgetProvider(Slot.LARGE)

open class SlotWidgetProvider internal constructor(private val slot: Slot) : PrayerWidgetProvider() {
  override fun onDeleted(context: Context, ids: IntArray) = WidgetSlots.forget(context, slot, ids)

  /** The home screen came from a backup, where the widgets had other ids; onUpdate follows */
  override fun onRestored(context: Context, oldIds: IntArray, newIds: IntArray) = WidgetSlots.move(context, slot, oldIds, newIds)
}

/** A tap that changes variables and opens a page: a receiver may not open one on every phone, so this unseen page does both */
class SlotTapActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    WidgetSlots.onTap(this, intent, null)
    PrayerWidgets.appIntent(this, intent.getStringExtra(EXTRA_PATH).orEmpty())?.let(::startActivity)
    finish()
  }
}

/**
 * The widget slots: blank widgets that show designs sent by JS (src/services/widgetSlots.ts), so a new design needs no
 * new app, only a new drawing ability does (SLOT_ENGINE). A design is drawn to a picture for light and one for dark
 * (SlotPainter); its countdowns, clocks and tap areas are views over it. Each widget keeps its design and its variables,
 * which its taps can change. Without a design it can draw, a widget is a plain panel that opens the app.
 *
 * Everything is drawn on one thread, in turn. A tap only stores its change before the drawing is queued, and a drawing
 * takes in every change stored until then, so quick taps are all counted and drawn together.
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

  private val parsedDesigns = Parsed<List<SlotDesign>>()
  private val parsedData = Parsed<SlotData>()

  private val painter = Executors.newSingleThreadExecutor()
  /** Ids of the widgets to draw again, or ALL */
  private val queue = HashSet<Int>()
  private val drawings = AtomicInteger()

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun key(slot: Slot, id: Int) = "${slot.code}_$id"

  /** The slot widgets on the home screen */
  private fun placed(context: Context): Map<Int, Slot> {
    val manager = AppWidgetManager.getInstance(context)
    return PROVIDERS.entries.flatMap { (slot, provider) -> manager.getAppWidgetIds(ComponentName(context, provider)).map { it to slot } }.toMap()
  }

  /** Never throws, as the other widgets are updated in the same go */
  fun isPlaced(context: Context): Boolean = try {
    placed(context).isNotEmpty()
  } catch (e: Exception) {
    Log.w(TAG, "Widgets not listed", e)
    false
  }

  /** Returns the ids of the designs this build can draw; throws on unreadable data, before it replaces the stored one */
  fun save(context: Context, designsJson: String, dataJson: String): List<String> {
    val designs = SlotParser.designs(designsJson)
    SlotData.parse(dataJson)
    val prefs = prefs(context)
    if (designsJson != prefs.getString(KEY_DESIGNS, null) || dataJson != prefs.getString(KEY_DATA, null)) {
      prefs.edit().putString(KEY_DESIGNS, designsJson).putString(KEY_DATA, dataJson).apply()
      PrayerWidgets.updateAll(context)
    }
    for ((slot, provider) in PROVIDERS) if (designs.any { slot in it.views }) offer(context, provider)
    return designs.map { it.id }
  }

  private fun designs(context: Context): List<SlotDesign> {
    val json = prefs(context).getString(KEY_DESIGNS, null) ?: return emptyList()
    return parsedDesigns.read(json) {
      try {
        SlotParser.designs(json)
      } catch (e: Exception) {
        Log.w(TAG, "Unreadable designs", e)
        emptyList()
      }
    }
  }

  private fun data(context: Context): SlotData {
    val json = prefs(context).getString(KEY_DATA, null) ?: return SlotData.NONE
    return parsedData.read(json) {
      try {
        SlotData.parse(json)
      } catch (e: Exception) {
        Log.w(TAG, "Unreadable values", e)
        SlotData.NONE
      }
    }
  }

  fun list(context: Context): List<Map<String, Any>> {
    val manager = AppWidgetManager.getInstance(context)
    return placed(context).map { (id, slot) ->
      val (width, height) = PrayerWidgets.widgetSizeDp(manager, id)
      mapOf("id" to id, "slot" to slot.code, "design" to prefs(context).getString(KEY_DESIGN + key(slot, id), null).orEmpty(), "width" to width.toDouble(), "height" to height.toDouble())
    }
  }

  fun setDesign(context: Context, id: Int, design: String) {
    val key = key(placed(context)[id] ?: return, id)
    synchronized(this) {
      prefs(context).edit().putString(KEY_DESIGN + key, design).remove(KEY_VARIABLES + key).remove(KEY_VARIABLES_DAY + key).apply()
    }
    drawSoon(context, id)
  }

  /** The ones changed since the widget was placed, without those that started over at midnight */
  fun variables(context: Context, id: Int): Map<String, Long> {
    val key = key(placed(context)[id] ?: return emptyMap(), id)
    return synchronized(this) { variables(context, key, ownDesign(context, key)) }
  }

  private fun variables(context: Context, key: String, design: SlotDesign?): Map<String, Long> = try {
    val stored = prefs(context).getString(KEY_VARIABLES + key, null)?.let { JSONObject(it) }?.let { v -> v.keys().asSequence().associateWith { v.getLong(it) } }.orEmpty()
    variablesOn(CalendarLeaf.today(), stored, prefs(context).getString(KEY_VARIABLES_DAY + key, null), design?.daily.orEmpty())
  } catch (e: Exception) {
    emptyMap()
  }

  /** Changes the named ones and leaves the rest */
  fun setVariables(context: Context, id: Int, variables: Map<String, Long>) {
    val key = key(placed(context)[id] ?: return, id)
    synchronized(this) { storeVariables(context, key, variables(context, key, ownDesign(context, key)) + variables) }
    drawSoon(context, id)
  }

  private fun storeVariables(context: Context, key: String, variables: Map<String, Long>) =
    prefs(context).edit().putString(KEY_VARIABLES + key, JSONObject(variables).toString()).putString(KEY_VARIABLES_DAY + key, CalendarLeaf.today()).apply()

  private fun ownDesign(context: Context, key: String): SlotDesign? =
    prefs(context).getString(KEY_DESIGN + key, null)?.let { own -> designs(context).find { it.id == own } }

  private fun statePrefixes(slot: Slot) = listOf(KEY_DESIGN, KEY_VARIABLES, KEY_VARIABLES_DAY).map { "$it${slot.code}_" }

  fun forget(context: Context, slot: Slot, ids: IntArray) = synchronized(this) {
    val edit = prefs(context).edit()
    for (prefix in statePrefixes(slot)) for (id in ids) edit.remove(prefix + id)
    edit.apply()
  }

  fun move(context: Context, slot: Slot, oldIds: IntArray, newIds: IntArray) = synchronized(this) {
    val edit = prefs(context).edit()
    // putString with null removes
    for ((key, value) in movedState(prefs(context).all, statePrefixes(slot), oldIds, newIds)) edit.putString(key, value)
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
    val preview = try {
      val drawing = drawing(context, slot, ALL, listOf(DEFAULT_SIZES.getValue(slot)), 0.5f, design, PrayerWidgets.slotValues(context, now), data(context), now)
      Bundle().apply { putParcelable(AppWidgetManager.EXTRA_APPWIDGET_PREVIEW, drawing.views) }
    } catch (e: Exception) {
      Log.w(TAG, "No preview of $designId", e)
      null
    }
    prefs(context).edit().putString(KEY_PINNED + slot.code, designId).putLong(KEY_PINNED_AT + slot.code, now).apply()
    return manager.requestPinAppWidget(ComponentName(context, PROVIDERS.getValue(slot)), preview, null)
  }

  /** The widget's design. A new widget takes the one waiting for it, or the first one for its size, and keeps it. */
  private fun designOf(context: Context, slot: Slot, id: Int, designs: List<SlotDesign>, now: Long): SlotDesign? = synchronized(this) {
    val prefs = prefs(context)
    val own = prefs.getString(KEY_DESIGN + key(slot, id), null)
    val fitting = designs.filter { slot in it.views }
    if (own != null) return fitting.find { it.id == own }
    val pinned = prefs.getString(KEY_PINNED + slot.code, null).takeIf { now - prefs.getLong(KEY_PINNED_AT + slot.code, 0) in 0..PIN_WAIT_MS }
    val design = fitting.find { it.id == pinned } ?: fitting.firstOrNull() ?: return null
    prefs.edit().putString(KEY_DESIGN + key(slot, id), design.id).remove(KEY_PINNED + slot.code).remove(KEY_PINNED_AT + slot.code).apply()
    return design
  }

  /** Draws every slot widget for this moment, with every widget update */
  fun updateSoon(context: Context) = drawSoon(context, ALL)

  /** `done` is called in any case, after the drawing */
  private fun drawSoon(context: Context, id: Int, done: () -> Unit = {}) {
    val app = context.applicationContext
    synchronized(queue) { queue += id }
    drawings.incrementAndGet()
    painter.execute {
      // An error here would end the app
      try {
        val ids = synchronized(queue) { queue.toSet().also { queue.clear() } }
        if (ids.isNotEmpty()) draw(app, ids)
      } catch (e: Throwable) {
        Log.w(TAG, "Widgets not drawn", e)
      } finally {
        drawings.decrementAndGet()
        done()
      }
    }
  }

  /** For a receiver at its end: its process is kept until the widgets it queued are drawn */
  fun holdWhileDrawing(goAsync: () -> BroadcastReceiver.PendingResult?) {
    if (drawings.get() == 0) return
    val pending = goAsync() ?: return
    painter.execute { pending.finish() }
  }

  private fun draw(context: Context, ids: Set<Int>) {
    val now = System.currentTimeMillis()
    val (designs, data) = designs(context) to data(context)
    val builtIn = try {
      PrayerWidgets.slotValues(context, now)
    } catch (e: Exception) {
      Log.w(TAG, "No times or verse for the widgets", e)
      emptyMap()
    }
    val drawings = placed(context).filterKeys { ALL in ids || it in ids }.mapNotNull { (id, slot) ->
      try {
        draw(context, slot, id, designs, builtIn, data, now)
      } catch (e: Exception) {
        Log.w(TAG, "Widget $id not updated", e)
        null
      }
    }
    if (drawings.isNotEmpty()) {
      slotRefreshAt(now, drawings.mapNotNull { it.next } + listOfNotNull(data.nextChange(now)))?.let { PrayerWidgets.refreshBy(context, it) }
    }
    refreshForNow(context, drawings.any { it.readsNow }, ALL in ids)
  }

  /** `next`: when a countdown ends or a count-up starts */
  private class Drawing(val views: RemoteViews, val next: Long?, val readsNow: Boolean)

  /** Null when the widget shows the plain panel */
  private fun draw(context: Context, slot: Slot, id: Int, designs: List<SlotDesign>, builtIn: Map<String, String>, data: SlotData, now: Long): Drawing? {
    val manager = AppWidgetManager.getInstance(context)
    val design = designOf(context, slot, id, designs, now)
    // Out of memory, or the launcher's limit is lower than ours: pictures of half the size take a quarter of the room
    if (design != null) for (quality in listOf(1f, 0.5f)) {
      try {
        return drawing(context, slot, id, sizes(manager, slot, id), quality, design, builtIn, data, now).also { manager.updateAppWidget(id, it.views) }
      } catch (e: Exception) {
        Log.w(TAG, "Widget $id not drawn", e)
      } catch (e: OutOfMemoryError) {
        Log.w(TAG, "Widget $id too large", e)
      }
    }
    manager.updateAppWidget(id, plain(context))
    return null
  }

  /** Draws the designs with `{now}` again later; `all`: every widget was drawn, so without one the alarm isn't needed */
  private fun refreshForNow(context: Context, needed: Boolean, all: Boolean) {
    val intent = Intent(context, PrayerAlarmReceiver::class.java).setAction(ACTION_SLOT_REFRESH)
    val set = PendingIntent.getBroadcast(context, 8, intent, PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE)
    val alarms = context.getSystemService(AlarmManager::class.java)
    if (needed && (all || set == null)) {
      val pending = PendingIntent.getBroadcast(context, 8, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
      alarms.set(AlarmManager.RTC, System.currentTimeMillis() + NOW_REFRESH_MS, pending)
    } else if (!needed && all && set != null) {
      alarms.cancel(set)
      set.cancel()
    }
  }

  private fun plain(context: Context) = RemoteViews(context.packageName, R.layout.widget_slot_plain).apply {
    setTextViewText(R.id.slot_name, context.applicationInfo.loadLabel(context.packageManager))
    setOnClickPendingIntent(R.id.slot_root, PrayerWidgets.openAppIntent(context, ""))
  }

  /** The sizes in dp the launcher may show the widget in: portrait first, and landscape where the two differ */
  private fun sizes(manager: AppWidgetManager, slot: Slot, id: Int): List<Pair<Float, Float>> {
    val options = manager.getAppWidgetOptions(id)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      @Suppress("DEPRECATION")
      val told = options.getParcelableArrayList<SizeF>(AppWidgetManager.OPTION_APPWIDGET_SIZES)
      val sizes = told.orEmpty().filter { it.width > 0f && it.height > 0f }.map { it.width to it.height }.distinct()
      if (sizes.isNotEmpty()) return sizes.take(MAX_SIZES)
    }
    val portrait = PrayerWidgets.widgetSizeDp(manager, id)
    if (portrait.first <= 0f || portrait.second <= 0f) return listOf(DEFAULT_SIZES.getValue(slot))
    val landscape = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH).toFloat() to options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT).toFloat()
    return listOf(portrait, landscape).filter { it.first > 0f && it.second > 0f }.distinct()
  }

  private fun drawing(
    context: Context, slot: Slot, id: Int, sizes: List<Pair<Float, Float>>, quality: Float, design: SlotDesign, builtIn: Map<String, String>, data: SlotData, now: Long,
  ): Drawing {
    val own = synchronized(this) { variables(context, key(slot, id), design) }
    val shared = builtIn + data.at(now) + (design.variables + own).mapValues { it.value.toString() }
    val metrics = context.resources.displayMetrics
    val pixels = pictureScale(sizes, metrics.widthPixels.toFloat() * metrics.heightPixels, metrics.density) * quality
    val all = sizes.map { size ->
      val (width, height) = size
      val values = SlotValues(shared + mapOf("width" to width.roundToInt().toString(), "height" to height.roundToInt().toString(), "widget" to id.toString()))
      val look = design.views.getValue(slot).at(width, height)
      val views = views(context, slot, id, design, look, size, pixels, values, now)
      Drawing(views, values.nextMoment(look.root, now), values.readNow)
    }
    val views = when {
      all.size == 1 -> all[0].views
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> RemoteViews(sizes.zip(all).associate { (size, drawing) -> SizeF(size.first, size.second) to drawing.views })
      else -> RemoteViews(all[1].views, all[0].views)
    }
    return Drawing(views, all.mapNotNull { it.next }.minOrNull(), all.any { it.readsNow })
  }

  private fun views(
    context: Context, slot: Slot, id: Int, design: SlotDesign, look: SlotLook, size: Pair<Float, Float>, pixels: Float, values: SlotValues, now: Long,
  ): RemoteViews {
    val (widthDp, heightDp) = size
    // The design grows with the widget and gets the room left over in one direction
    val zoom = look.base?.let { minOf(widthDp / it.first, heightDp / it.second) } ?: 1f
    val painter = SlotPainter(context, values, zoom * pixels, now)
    val frames = SlotLayout(values, painter).place(look.root, widthDp / zoom, heightDp / zoom)
    return RemoteViews(context.packageName, R.layout.widget_slot).apply {
      val description = values.text(design.description)
      for ((image, dark) in listOf(R.id.slot_light to false, R.id.slot_dark to true)) {
        setImageViewBitmap(image, painter.draw(frames, (widthDp * pixels).roundToInt().coerceAtLeast(1), (heightDp * pixels).roundToInt().coerceAtLeast(1), dark))
        setContentDescription(image, description)
      }
      setOnClickPendingIntent(R.id.slot_open, PrayerWidgets.openAppIntent(context, values.path(design.path)))
      removeAllViews(R.id.slot_live)
      // Screen pixels per unit: the views over the picture aren't held to its budget
      val unit = zoom * context.resources.displayMetrics.density
      for (frame in frames.filter { it.node.type in LIVE_TYPES }.take(MAX_LIVE)) {
        live(context, painter, frame, size, unit, values, now)?.let { addView(R.id.slot_live, it) }
      }
      val shown = frames.associateBy { it.node }
      // Each node keeps its own area, also while it is hidden: a finger already down must not end up on another action
      val tapped = look.root.withChildren().filter { it.taps.isNotEmpty() }
      if (tapped.size > TAP_IDS.size) Log.w(TAG, "${design.id} has more than ${TAP_IDS.size} tap areas")
      for ((i, ids) in TAP_IDS.withIndex()) {
        val frame = tapped.getOrNull(i)?.let { shown[it] }
        setViewVisibility(ids.first, if (frame == null) View.GONE else View.VISIBLE)
        if (frame != null) tapArea(ids, context, slot, id, design, frame, size, unit, values)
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

  /** A countdown, count-up or clock; null for one that doesn't run now */
  private fun live(context: Context, painter: SlotPainter, frame: SlotFrame, size: Pair<Float, Float>, unit: Float, values: SlotValues, now: Long): RemoteViews? {
    val node = frame.node
    val clock = node.type == NodeType.CLOCK
    if (!clock && values.runningSample(node, now) == null) return null
    return RemoteViews(context.packageName, if (clock) R.layout.widget_slot_clock else R.layout.widget_slot_countdown).apply {
      // Only a pixel's worth of room on the sides could cut the last digit, so the text is free to the widget's edge there
      val (left, right) = frame.x + node.pad.left to frame.x + frame.width - node.pad.right
      val (top, bottom) = frame.y + node.pad.top to frame.y + frame.height - node.pad.bottom
      val edge = size.first * context.resources.displayMetrics.density / unit
      when (node.alignX) {
        SlotAlign.END -> place(R.id.slot_live_part, context, size, unit, 0f, top, right, bottom)
        SlotAlign.CENTER -> place(R.id.slot_live_part, context, size, unit, left - 2, top, right + 2, bottom)
        else -> place(R.id.slot_live_part, context, size, unit, left, top, edge, bottom)
      }
      val across = when (node.alignX) {
        SlotAlign.END -> Gravity.RIGHT
        SlotAlign.CENTER -> Gravity.CENTER_HORIZONTAL
        else -> Gravity.LEFT
      }
      setInt(R.id.slot_live_part, "setGravity", across or Gravity.CENTER_VERTICAL)
      val textSize = painter.liveSize(frame) * unit
      for ((view, color) in listOf(R.id.slot_live_light to node.color.light, R.id.slot_live_dark to node.color.dark)) {
        if (clock) setClock(view, node, values) else {
          setChronometer(view, SystemClock.elapsedRealtime() + (values.moment(node)!! - now), null, true)
          setChronometerCountDown(view, node.type == NodeType.COUNTDOWN)
        }
        setTextViewTextSize(view, TypedValue.COMPLEX_UNIT_PX, textSize)
        setTextColor(view, color)
      }
    }
  }

  private fun RemoteViews.setClock(view: Int, node: SlotNode, values: SlotValues) {
    values.text(node.zone).takeIf { it.isNotEmpty() }?.let { setString(view, "setTimeZone", it) }
    node.formats?.let { (twelve, twentyFour) ->
      setCharSequence(view, "setFormat12Hour", twelve)
      setCharSequence(view, "setFormat24Hour", twentyFour)
    }
  }

  private fun RemoteViews.tapArea(
    ids: Pair<Int, Int>, context: Context, slot: Slot, id: Int, design: SlotDesign, frame: SlotFrame, size: Pair<Float, Float>, unit: Float, values: SlotValues,
  ) {
    val (place, area) = ids
    place(place, context, size, unit, frame.x, frame.y, frame.x + frame.width, frame.y + frame.height)
    val taps = frame.node.taps
    val path = taps.firstNotNullOfOrNull { it as? SlotTap.Open }?.let { values.path(it.path) }
    val changes = taps.any { it !is SlotTap.Open }
    setOnClickPendingIntent(area, if (path != null && !changes) PrayerWidgets.openAppIntent(context, path) else changeIntent(context, slot, id, design, taps, path))
    setContentDescription(area, values.text(frame.node.description))
  }

  private fun changeIntent(context: Context, slot: Slot, id: Int, design: SlotDesign, taps: List<SlotTap>, path: String?): PendingIntent {
    val changes = SlotParser.write(taps)
    val intent = Intent(context, if (path == null) PrayerAlarmReceiver::class.java else SlotTapActivity::class.java)
      .setAction(ACTION_SLOT_TAP)
      // Extras don't tell PendingIntents apart, the address does. It says what the tap does, so an area still on the
      // screen from the last picture never turns into another one.
      .setData(Uri.fromParts("slot", "${key(slot, id)}/${design.id}/$changes/${path.orEmpty()}", null))
      .putExtra(EXTRA_ID, id)
      .putExtra(EXTRA_SLOT, slot.code)
      .putExtra(EXTRA_DESIGN, design.id)
      .putExtra(EXTRA_TAPS, changes)
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    if (path == null) return PendingIntent.getBroadcast(context, 7, intent.addFlags(Intent.FLAG_RECEIVER_FOREGROUND), flags)
    return PendingIntent.getActivity(context, 7, intent.putExtra(EXTRA_PATH, path).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), flags)
  }

  /** A tap that changes variables. Only this app's own PendingIntents get here: neither the receiver nor the activity is exported. */
  fun onTap(context: Context, intent: Intent, pending: BroadcastReceiver.PendingResult?) {
    val finished = AtomicBoolean()
    val finish = { if (finished.compareAndSet(false, true)) pending?.finish() }
    if (!change(context, intent)) {
      finish()
      return
    }
    drawSoon(context, intent.getIntExtra(EXTRA_ID, ALL)) { finish() }
    if (pending != null) Handler(Looper.getMainLooper()).postDelayed({ finish() }, TAP_HOLD_MS)
  }

  private fun change(context: Context, intent: Intent): Boolean = try {
    val key = key(requireNotNull(Slot.of(intent.getStringExtra(EXTRA_SLOT).orEmpty())), intent.getIntExtra(EXTRA_ID, ALL))
    val taps = SlotParser.read(intent.getStringExtra(EXTRA_TAPS).orEmpty())
    synchronized(this) {
      val design = ownDesign(context, key)
      // Otherwise the widget was given another design since it was drawn
      (design != null && design.id == intent.getStringExtra(EXTRA_DESIGN)).also { same ->
        if (same) storeVariables(context, key, changedVariables(variables(context, key, design), design!!.variables, taps))
      }
    }
  } catch (e: Exception) {
    Log.w(TAG, "Unreadable tap", e)
    false
  }
}
