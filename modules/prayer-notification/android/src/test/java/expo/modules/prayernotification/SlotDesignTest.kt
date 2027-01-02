package expo.modules.prayernotification

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class SlotDesignTest {
  private val noValues = SlotValues(emptyMap())
  /** Every letter is 10 wide and a line 20 high */
  private val measurer = SlotMeasurer { node, maxWidth, _ -> minOf(node.text.length * 10f, maxWidth) to 20f }

  private fun design(root: String, more: String = "", id: String = "a") =
    """{ "id": "$id", $more "views": { "small": { "base": [160, 160], "root": $root } } }"""

  private fun designs(vararg designs: String) = SlotParser.designs("""{ "designs": [${designs.joinToString()}] }""")

  private fun root(json: String) = designs(design(json)).single().views.getValue(Slot.SMALL).at(160f, 160f).root

  private fun frames(json: String, values: SlotValues = noValues, width: Float = 100f, height: Float = 100f) =
    SlotLayout(values, measurer).place(root(json), width, height).map { listOf(it.x, it.y, it.width, it.height) }

  @Test
  fun brokenDesignsAreLeftOut() {
    val good = design("""{ "type": "box" }""", id = "good")
    val bad = listOf(
      design("""{ "type": "star" }"""),
      design("""{ "type": "box" }""", """"engine": 99,"""),
      design("""{ "type": "box" }""", id = "../x"),
      design("""{ "type": "box", "fill": "red" }"""),
      design("""{ "type": "box", "pad": -4 }"""),
      design("""{ "type": "icon", "path": "M0 0 K5" }"""),
      design("""{ "type": "box", "tap": [{ "open": "home" }, { "open": "qibla" }] }"""),
      design("""{ "type": "box", "when": ["{a}", "~", 1] }"""),
      design("""{ "type": "clock", "format": "'open" }"""),
      design("""{ "type": "row", "children": [7] }"""),
      """{ "id": "a", "views": {} }""", """{ "id": "a", "views": { "huge": { "root": { "type": "box" } } } }""", "5",
      design("""{ "type": "box", "children": [""".repeat(20) + """{ "type": "box" }""" + "] }".repeat(20)),
    )
    assertEquals(listOf("good"), designs(*bad.toTypedArray(), good).map { it.id })
    assertThrows(Exception::class.java) { SlotParser.designs("<html>") }
  }

  @Test
  fun colors() {
    val node = designs(design("""{ "type": "box", "fill": "ink", "stroke": ["#102030", "#80ffffff"] }""", """"colors": { "ink": ["#000000", "#FFFFFF"] },"""))
      .single().views.getValue(Slot.SMALL).at(160f, 160f).root
    assertEquals(listOf(0xFF000000.toInt(), 0xFFFFFFFF.toInt()), listOf(node.fill!!.light, node.fill!!.dark))
    assertEquals(listOf(0xFF102030.toInt(), 0x80FFFFFF.toInt()), listOf(node.stroke!!.light, node.stroke!!.dark))
  }

  @Test
  fun weightsShareWhatIsLeft() = assertEquals(
    listOf(listOf(0f, 0f, 100f, 100f), listOf(10f, 10f, 30f, 20f), listOf(45f, 10f, 15f, 20f), listOf(65f, 10f, 25f, 20f)).map { it[0] to it[1] },
    frames(
      """{ "type": "row", "pad": 10, "gap": 5, "children": [
        { "type": "text", "text": "abc" }, { "type": "text", "text": "a", "width": 15 }, { "type": "text", "text": "b", "weight": 1 } ] }""",
    ).map { it[0] to it[1] },
  )

  @Test
  fun weightedSizes() = assertEquals(
    listOf(listOf(0f, 0f, 100f, 25f), listOf(0f, 25f, 100f, 75f)),
    frames("""{ "type": "column", "children": [{ "type": "box", "width": "fill", "weight": 1 }, { "type": "box", "width": "fill", "weight": 3 }] }""").drop(1),
  )

  @Test
  fun alignment() {
    assertEquals(listOf(listOf(40f, 80f, 20f, 20f)), frames("""{ "type": "box", "alignX": "center", "alignY": "end", "children": [{ "type": "text", "text": "ab" }] }""").drop(1))
    assertEquals(
      listOf(0f, 45f, 90f),
      frames("""{ "type": "row", "alignX": "between", "children": [${List(3) { """{ "type": "box", "width": 10, "height": 10 }""" }.joinToString()}] }""").drop(1).map { it[0] },
    )
  }

  @Test
  fun hiddenNodesTakeNoRoom() {
    val json = """{ "type": "row", "gap": 10, "children": [
      { "type": "text", "text": "ab", "when": ["{next}", "Öğle"] }, { "type": "text", "text": "c", "unless": ["{count}", 0] } ] }"""
    assertEquals(listOf(0f, 30f), frames(json, SlotValues(mapOf("next" to "Öğle", "count" to "3"))).drop(1).map { it[0] })
    assertEquals(listOf(0f), frames(json, SlotValues(mapOf("next" to "Akşam", "count" to "3"))).drop(1).map { it[0] })
    assertEquals(1, frames(json, SlotValues(mapOf("next" to "Akşam", "count" to "0"))).size)
  }

  @Test
  fun deepDesignsAreMeasuredOnce() {
    var measured = 0
    val counting = SlotMeasurer { _, _, _ -> measured++; 10f to 10f }
    val json = """{ "type": "column", "children": [""".repeat(15) + """{ "type": "text", "text": "a" }""" + "] }".repeat(15)
    SlotLayout(noValues, counting).place(root(json), 100f, 100f)
    assertTrue("$measured", measured < 20)
  }

  @Test
  fun bindings() {
    val values = SlotValues(mapOf("next" to "Akşam", "count" to "40", "versePath" to "surah/2/verse/255", "bad" to "x y"))
    assertEquals("Akşam 40  {a b}", values.text("{next} {count} {unknown} {a b}"))
    assertEquals("surah/2/verse/255", values.path("{versePath}"))
    assertEquals("", values.path("{bad}"))
    assertEquals("search/%C5%9Ferh?q=a%20b", values.path("search/%C5%9Ferh?q=a%20b"))
    for (bad in listOf("a%2", "a%zz", "https://x.com", "a b", "a#b", "a\\b")) assertEquals(bad, "", values.path(bad))
    fun share(value: String, max: String) = values.share(root("""{ "type": "ring", "value": "$value", "max": "$max" }"""))
    assertEquals(listOf(0.4f, 1f, 0f, 0f), listOf(share("{count}", "100"), share("{count}", "33"), share("{next}", "33"), share("5", "0")))
  }

  @Test
  fun variables() {
    val taps = SlotParser.read("""[{ "add": "count", "modulo": 33 }, { "add": "total", "by": 2 }]""")
    val first = mapOf("count" to 32L, "total" to 0L)
    val once = changedVariables(emptyMap(), first, taps)
    assertEquals(mapOf("count" to 0L, "total" to 2L), once)
    assertEquals(mapOf("count" to 1L, "total" to 4L), changedVariables(once, first, SlotParser.read(SlotParser.write(taps))))
    assertEquals(mapOf("count" to 32L, "total" to 2L), changedVariables(once, first, SlotParser.read("""[{ "reset": "count" }]""")))
    assertEquals(mapOf("n" to 4L), changedVariables(emptyMap(), emptyMap(), listOf(SlotTap.Add("n", -1, 5))))
  }

  @Test
  fun timeline() {
    val data = SlotData.parse("""{ "values": { "a": 1, "b": "x" }, "timeline": [{ "at": 200, "values": { "a": 3 } }, { "at": 100, "values": { "a": 2 } }] }""")
    assertEquals(listOf("1", "2", "2", "3"), listOf(50L, 100L, 199L, 300L).map { data.at(it)["a"] })
    assertEquals("x", data.at(300)["b"])
    assertEquals(listOf(100L, 200L, null), listOf(50L, 100L, 200L).map { data.nextChange(it) })
  }

  private fun shows(condition: String, vararg values: Pair<String, String>, key: String = "when") =
    SlotValues(mapOf(*values)).shows(root("""{ "type": "box", "$key": $condition }"""))

  @Test
  fun conditions() {
    val values = arrayOf("count" to "9", "time" to "09:30", "now" to "1767300000000")
    for (condition in listOf(
      """["{count}", 9]""", """["{count}", "<", 10]""", """["{count}", ">=", 9]""", """["{count}", "!=", 8]""", """["{time}", ">", "09:05"]""",
      """["{now}", "<", "1767300000001"]""", """[["{count}", ">", 5], ["{count}", "<", 10]]""",
    )) {
      assertTrue(condition, shows(condition, *values))
      assertFalse(condition, shows(condition, *values, key = "unless"))
    }
    for (condition in listOf("""["{count}", ">", 10]""", """["{missing}", "<", 10]""", """["{missing}", ">=", 0]""", """[["{count}", ">", 5], ["{count}", "<", 7]]""")) {
      assertFalse(condition, shows(condition, *values))
      assertTrue(condition, shows(condition, *values, key = "unless"))
    }
  }

  @Test
  fun timePassing() {
    val bar = root("""{ "type": "progress", "value": "{now}", "min": "{currentAt}", "max": "{nextAt}" }""")
    val values = SlotValues(mapOf("now" to "1767300900000", "currentAt" to "1767300000000", "nextAt" to "1767303600000"))
    assertFalse(values.readNow)
    assertEquals(0.25f, values.share(bar), 0.0001f)
    assertTrue(values.readNow)
    assertEquals(0f, SlotValues(mapOf("now" to "5")).share(bar))
  }

  @Test
  fun breakpoints() {
    fun look(text: String) = """"base": [10, 10], "root": { "type": "text", "text": "$text" }"""
    val view = SlotParser.designs(
      """{ "designs": [{ "id": "a", "views": { "small": { ${look("own")}, "sizes": [
        { "minWidth": 300, "minHeight": 300, ${look("big")} }, { "maxHeight": 90, ${look("low")} }, { "minWidth": 300, ${look("wide")} }] } } }] }""",
    ).single().views.getValue(Slot.SMALL)
    assertEquals(listOf("own", "big", "low", "wide"), listOf(160f to 160f, 300f to 300f, 350f to 80f, 350f to 160f).map { (w, h) -> view.at(w, h).root.text })
  }

  @Test
  fun textSizeIsCapped() = assertEquals(400f, root("""{ "type": "text", "text": "a", "size": 1e9 }""").size)

  @Test
  fun dailyVariables() {
    val design = designs(design("""{ "type": "box" }""", """"variables": { "total": 5, "today": { "first": 1, "daily": true } },""")).single()
    assertEquals(mapOf("total" to 5L, "today" to 1L), design.variables)
    assertEquals(setOf("today"), design.daily)
    val stored = mapOf("total" to 40L, "today" to 33L)
    fun on(day: String, storedOn: String?) = variablesOn(day, stored, storedOn, design.daily)
    assertEquals(stored, on("2027-01-02", "2027-01-02"))
    assertEquals(mapOf("total" to 40L), on("2027-01-03", "2027-01-02"))
    // Flown west over midnight
    assertEquals(stored, on("2027-01-01", "2027-01-02"))
    // A tap after midnight counts from the first value
    assertEquals(mapOf("total" to 40L, "today" to 2L), changedVariables(on("2027-01-03", "2027-01-02"), design.variables, listOf(SlotTap.Add("today", 1, 0))))
  }

  @Test
  fun tapsThatChangeAndOpen() {
    val taps = root("""{ "type": "box", "tap": [{ "add": "count" }, { "open": "zikirmatik" }] }""").taps
    assertEquals(mapOf("count" to 1L), changedVariables(emptyMap(), emptyMap(), taps))
    assertEquals(1, SlotParser.read(SlotParser.write(taps)).size)
  }

  @Test
  fun refreshesAreAMinuteApart() {
    val now = 1_000_000L
    assertNull(slotRefreshAt(now, listOf(now, now - 5)))
    assertEquals(now + 60_000, slotRefreshAt(now, listOf(now + 1000, now + 2000)))
    assertEquals(now + 90_000, slotRefreshAt(now, listOf(now + 200_000, now + 90_000)))
  }

  @Test
  fun countdownsAndCountUps() {
    fun sample(json: String, at: Long, now: Long) = SlotValues(mapOf("nextAt" to "$at", "currentAt" to "$at")).runningSample(root(json), now)
    val (down, up, hour) = Triple("""{ "type": "countdown" }""", """{ "type": "countup" }""", 3_600_000L)
    assertEquals(listOf("00:00", "0:00:00", "00:00:00", null, null), listOf(hour - 1, hour, 10 * hour, 0, -5).map { sample(down, 10 * hour + it, 10 * hour) })
    assertEquals(listOf("00:00:00", "000:00:00", null), listOf(0, 90 * hour, -5).map { sample(up, 100 * hour - it, 100 * hour) })
    assertNull(SlotValues(emptyMap()).runningSample(root(down), 5))
    val both = root("""{ "type": "box", "children": [$down, { "type": "countup", "from": 70 }, { "type": "countdown", "to": 60, "when": [1, 2] }] }""")
    assertEquals(70L, SlotValues(mapOf("nextAt" to "90")).nextMoment(both, 50))
    assertEquals(90L, SlotValues(mapOf("nextAt" to "90")).nextMoment(both, 70))
  }

  @Test
  fun picturesStayWithinTheBudget() {
    assertEquals(2.75f, pictureScale(listOf(160f to 160f), 1080f * 2400, 2.75f))
    val sizes = listOf(360f to 400f, 700f to 300f, 700f to 400f, 360f to 300f)
    val scale = pictureScale(sizes, 1080f * 2400, 2.75f)
    val pixels = sizes.sumOf { (w, h) -> 2.0 * w * scale * h * scale }
    assertTrue("$pixels", scale < 2.75f && pixels < 1.25 * 1080 * 2400)
  }

  @Test
  fun restoredWidgetsKeepTheirState() {
    val stored = mapOf("d_1" to "a", "d_2" to "b", "d_3" to "c", "v_1" to "x", "d_9" to "stale")
    // 2 is the old id of one widget and the new one of another
    val moved = movedState(stored, listOf("d_", "v_"), intArrayOf(1, 2, 3), intArrayOf(2, 5, 9))
    assertEquals(mapOf("d_1" to null, "d_2" to "a", "d_3" to null, "d_5" to "b", "d_9" to "c", "v_1" to null, "v_2" to "x", "v_3" to null, "v_5" to null, "v_9" to null), moved)
  }

  private fun path(d: String) = SvgPath(d).steps()

  @Test
  fun iconPaths() {
    assertEquals("MLLLZMC", path("M1,2 3 4h5v-1zm1 1c1-1.5.5.5 2,2").joinToString("") { it.command.toString() })
    assertArrayEquals(floatArrayOf(8f, 3f), path("M1,2 3 4h5v-1").last().at, 0.001f)
    // A half circle as two quarters, the flags written without spaces
    val arc = path("M0 0A5 5 0 0110 0")
    assertEquals("MCC", arc.joinToString("") { it.command.toString() })
    assertArrayEquals(floatArrayOf(5f, -5f), arc[1].at.takeLast(2).toFloatArray(), 0.001f)
    assertArrayEquals(floatArrayOf(10f, 0f), arc[2].at.takeLast(2).toFloatArray(), 0.001f)
    for (bad in listOf("", "L1 1", "M1", "M1 1Z5 5", "M1 1 X")) assertThrows(bad, IllegalArgumentException::class.java) { path(bad) }
  }
}
