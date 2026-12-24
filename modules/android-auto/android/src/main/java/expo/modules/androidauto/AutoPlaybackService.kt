package expo.modules.androidauto

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.net.Uri
import android.os.Bundle
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.CommandButton
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaSession
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import java.io.ByteArrayOutputStream
import java.util.Locale

/**
 * The Quran in Android Auto: a media library (surahs, juz, settings) the car browses, and the player that
 * recites it verse by verse. It runs on its own, so the car works with the app closed.
 *
 * Ids: "root", "surahs", "juz", "recents", "saved", "settings", "set:reciter|speed|mode" and "f:N" (a surah's verses)
 * are folders; "s:N" plays a surah, "j:N" a juz, "resume" the last position, "v:S:V" a verse (and the queue's items);
 * "r:id", "p:speed" and "m:mode" are settings (picking one applies it and goes on reciting with it).
 */
class AutoPlaybackService : MediaLibraryService() {
  private var session: MediaLibrarySession? = null
  private lateinit var player: ExoPlayer

  override fun onCreate() {
    super.onCreate()
    instance = this
    player = ExoPlayer.Builder(this)
      .setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_SPEECH).build(), true)
      .setHandleAudioBecomingNoisy(true)
      .build()
    player.addListener(object : Player.Listener {
      override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
        refreshCurrentItem()
        parseVerseId(mediaItem?.mediaId)?.let { (surah, verse) -> AutoStore.setLastPosition(this@AutoPlaybackService, surah, verse) }
        publishPlayback()
      }

      override fun onIsPlayingChanged(isPlaying: Boolean) {
        publishPlayback()
      }

      override fun onPlaybackStateChanged(playbackState: Int) {
        if (playbackState == Player.STATE_ENDED) playNextSurah()
        // The duration is known once the verse is ready
        if (playbackState == Player.STATE_READY) publishPlayback()
      }

      // A verse that isn't downloaded can't be streamed without a connection: the car says so in the app's language
      override fun onPlayerErrorChanged(error: PlaybackException?) {
        val session = session ?: return
        if (error != null && isNetworkError(error)) {
          val message = AutoStore.state(this@AutoPlaybackService).label("offline", "İnternet bağlantısı yok")
          session.setPlaybackException(PlaybackException(message, error, error.errorCode))
        } else {
          session.setPlaybackException(null)
        }
      }
    })
    // A unique id: expo-audio's lock-screen session uses the default "" and Media3 throws on duplicate ids
    session = MediaLibrarySession.Builder(this, player, LibraryCallback()).setId("kuran360-auto").build()
    updateButtons()
  }

  override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaLibrarySession? = session

  override fun onTaskRemoved(rootIntent: android.content.Intent?) {
    if (!player.playWhenReady || player.mediaItemCount == 0) stopSelf()
  }

  override fun onDestroy() {
    instance = null
    carControllers.clear()
    carConnected = false
    lastPlayback = null
    playbackListener?.invoke(emptyMap())
    session?.release()
    session = null
    player.release()
    super.onDestroy()
  }

  /** Tells the app (AndroidAutoModule) what the car plays now; runs on the main thread, where the player lives */
  private fun publishPlayback() {
    val playback = parseVerseId(player.currentMediaItem?.mediaId)?.let { (surah, verse) ->
      mapOf(
        "surah" to surah, "verse" to verse, "isPlaying" to player.isPlaying,
        // Milliseconds at the time of this change (not ticking); 0 while the duration is unknown
        "position" to player.currentPosition.coerceAtLeast(0).toDouble(),
        "duration" to (player.duration.takeIf { it != C.TIME_UNSET && it > 0 }?.toDouble() ?: 0.0),
      )
    }
    lastPlayback = playback
    playbackListener?.invoke(playback ?: emptyMap())
  }

  private fun parseVerseId(id: String?): Pair<Int, Int>? {
    val parts = id?.split(":") ?: return null
    if (parts.size != 3 || parts[0] != "v") return null
    val surah = parts[1].toIntOrNull() ?: return null
    val verse = parts[2].toIntOrNull() ?: return null
    return if (surah in 1..114 && verse in 1..AutoStore.VERSE_COUNTS[surah - 1]) surah to verse else null
  }

  /** The title shows the speed, so a verse queued at another speed gets its title renewed when it plays (or the speed changes) */
  private fun refreshCurrentItem() {
    val item = player.currentMediaItem ?: return
    val (surah, verse) = parseVerseId(item.mediaId) ?: return
    val state = AutoStore.state(this)
    if (item.mediaMetadata.extras?.getFloat(EXTRA_SPEED) == state.speed) return
    val index = player.currentMediaItemIndex
    val position = player.currentPosition
    player.replaceMediaItem(index, verseItem(state, surah, verse))
    player.seekTo(index, position)
  }

  private fun applyPlayerSettings() {
    val state = AutoStore.state(this)
    player.setPlaybackSpeed(state.speed)
    player.repeatMode = when (state.mode) {
      "loopVerse" -> Player.REPEAT_MODE_ONE
      "loopSurah" -> Player.REPEAT_MODE_ALL
      else -> Player.REPEAT_MODE_OFF
    }
  }

  /** The surah finished: on to the next one when the play mode says so */
  private fun playNextSurah() {
    val current = parseVerseId(player.currentMediaItem?.mediaId)?.first ?: return
    if (AutoStore.state(this).mode != "nextSurah" || current >= 114) return
    player.setMediaItems(surahItems(current + 1), 0, 0)
    player.prepare()
    player.play()
  }

  private fun isNetworkError(error: PlaybackException): Boolean = error.errorCode in NETWORK_ERRORS

  /** The downloaded file when the verse is on the device, else its address on the network */
  private fun verseUri(state: AutoState, surah: Int, verse: Int): Uri =
    state.localVerseFile(state.reciter.id, surah, verse)?.let { Uri.fromFile(it) } ?: Uri.parse(verseUrl(state.reciter.folder, surah, verse))

  /** A folder on kuran360.com, or the absolute base URL of a folder on another host (EveryAyah) */
  private fun verseUrl(folder: String, surah: Int, verse: Int): String {
    val base = if (folder.startsWith("http://") || folder.startsWith("https://")) folder else "https://kuran360.com/$folder"
    return "$base/${surah.toString().padStart(3, '0')}${verse.toString().padStart(3, '0')}.mp3"
  }

  private fun snippet(text: String?, length: Int = MEAL_SNIPPET_LENGTH): String? = when {
    text == null -> null
    text.length <= length -> text
    else -> text.take(length).trimEnd() + "…"
  }

  private fun verseItem(state: AutoState, surah: Int, verse: Int): MediaItem {
    val meal = snippet(AutoStore.meal(this, surah, verse))
    val metadata = MediaMetadata.Builder()
      // The speed is in the title (it's the only place the screen shows it) unless it's the normal one
      .setTitle("${state.surahName(surah)} · ${state.verseLabel(verse)}" + if (state.speed != 1f) " · ${state.speed}x" else "")
      // The now playing screen shows only the title and the artist line: the translation goes on the artist line
      .setArtist(meal ?: state.reciter.name)
      .setAlbumTitle("${state.reciter.name} · ${state.speed}x")
      .setSubtitle(meal)
      .setDescription(meal)
      .setArtworkUri(Uri.parse(ARTWORK_URL))
      .setMediaType(MediaMetadata.MEDIA_TYPE_MUSIC)
      .setIsPlayable(true)
      .setIsBrowsable(false)
      .setExtras(Bundle().apply { putFloat(EXTRA_SPEED, state.speed) })
      .build()
    return MediaItem.Builder()
      .setMediaId("v:$surah:$verse")
      .setUri(verseUri(state, surah, verse))
      .setMediaMetadata(metadata)
      .build()
  }

  private fun surahItems(surah: Int): List<MediaItem> {
    val state = AutoStore.state(this)
    return (1..AutoStore.VERSE_COUNTS[surah - 1]).map { verseItem(state, surah, it) }
  }

  private val badges = HashMap<Int, ByteArray>()

  /** A green circle with the surah or juz number, shown in place of artwork in the lists */
  private fun badge(number: Int): ByteArray = badges.getOrPut(number) {
    val size = 128
    val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    paint.color = Color.parseColor("#10422C")
    canvas.drawCircle(size / 2f, size / 2f, size / 2f, paint)
    paint.color = Color.WHITE
    paint.textAlign = Paint.Align.CENTER
    paint.isFakeBoldText = true
    paint.textSize = if (number >= 100) 48f else 58f
    canvas.drawText(number.toString(), size / 2f, size / 2f - (paint.ascent() + paint.descent()) / 2f, paint)
    ByteArrayOutputStream().also { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
  }

  private fun entry(id: String, title: String, subtitle: String?, playable: Boolean, badgeNumber: Int? = null, gridPlayables: Boolean = false): MediaItem {
    val metadata = MediaMetadata.Builder()
      .apply {
        // Content style hints for the folder's children: the juz as a grid of number badges
        if (gridPlayables) setExtras(Bundle().apply { putInt(CONTENT_STYLE_PLAYABLE_HINT, CONTENT_STYLE_GRID) })
      }
      .setTitle(title)
      .setSubtitle(subtitle)
      .apply { if (badgeNumber != null) setArtworkData(badge(badgeNumber), MediaMetadata.PICTURE_TYPE_FRONT_COVER) }
      .setMediaType(if (playable) MediaMetadata.MEDIA_TYPE_MUSIC else MediaMetadata.MEDIA_TYPE_FOLDER_MIXED)
      .setIsPlayable(playable)
      .setIsBrowsable(!playable)
      .build()
    return MediaItem.Builder().setMediaId(id).setMediaMetadata(metadata).build()
  }

  private fun children(parentId: String): List<MediaItem> {
    val state = AutoStore.state(this)
    return when (parentId) {
      "root" -> buildList {
        AutoStore.lastPosition(this@AutoPlaybackService)?.let { (surah, verse) ->
          add(entry("resume", state.label("resume", "Devam et"), "${state.surahName(surah)} · ${state.verseLabel(verse)}", true))
        }
        if (AutoStore.recentPositions(this@AutoPlaybackService).isNotEmpty()) add(entry("recents", state.label("recents", "Son dinlenenler"), null, false))
        if (state.bookmarks.isNotEmpty()) add(entry("saved", state.label("saved", "Kaydedilenler"), null, false))
        add(entry("surahs", state.label("surahs", "Sureler"), null, false))
        add(entry("juz", state.label("juz", "Cüzler"), null, false, gridPlayables = true))
        add(entry("settings", state.label("settings", "Ayarlar"), null, false))
      }
      "surahs" -> (1..114).map { entry("f:$it", state.surahName(it), state.verseCountLabel(AutoStore.VERSE_COUNTS[it - 1]), false, it) }
      "recents" -> AutoStore.recentPositions(this@AutoPlaybackService).map { (surah, verse) -> verseEntry(state, surah, verse, showSurah = true) }
      "saved" -> state.bookmarks.take(MAX_SAVED).map { (surah, verse) -> verseEntry(state, surah, verse, showSurah = true) }
      "juz" -> AutoStore.JUZ_STARTS.mapIndexed { i, (surah, verse) ->
        entry("j:${i + 1}", state.juzLabel(i + 1), "${state.surahName(surah)} · ${state.verseLabel(verse)}", true, i + 1)
      }
      "settings" -> listOf(
        entry("set:reciter", state.label("reciter", "Kârî"), state.reciter.name, false),
        entry("set:speed", state.label("speed", "Hız"), "${state.speed}x", false),
        entry("set:mode", state.label("playMode", "Çalma"), state.modeLabel(state.mode), false),
      )
      "set:reciter" -> state.reciters.map { entry("r:${it.id}", mark(it.id == state.reciter.id, it.name), null, true) }
      "set:speed" -> AutoStore.SPEEDS.map { entry("p:$it", mark(it == state.speed, "${it}x"), null, true) }
      "set:mode" -> AutoStore.MODES.map { entry("m:$it", mark(it == state.mode, state.modeLabel(it)), null, true) }
      else -> if (parentId.startsWith("f:")) surahChildren(state, parentId.removePrefix("f:").toIntOrNull()) else emptyList()
    }
  }

  /** A surah's folder: play it from the start, then its verses with the translation under them */
  private fun surahChildren(state: AutoState, surah: Int?): List<MediaItem> {
    if (surah == null || surah !in 1..114) return emptyList()
    val verses = (1..AutoStore.VERSE_COUNTS[surah - 1]).map { verseEntry(state, surah, it, showSurah = false) }
    return listOf(entry("s:$surah", "▶ ${state.label("playAll", "Baştan çal")}", state.surahName(surah), true)) + verses
  }

  /** A verse in a list: its number (and surah) as the title and the translation under it */
  private fun verseEntry(state: AutoState, surah: Int, verse: Int, showSurah: Boolean): MediaItem {
    val title = if (showSurah) "${state.surahName(surah)} · ${state.verseLabel(verse)}" else state.verseLabel(verse)
    return entry("v:$surah:$verse", title, snippet(AutoStore.meal(this, surah, verse), LIST_SNIPPET_LENGTH), true)
  }

  private fun mark(selected: Boolean, title: String) = if (selected) "✓ $title" else title

  /** The queue to play for an item the car picked, and where to start in it; null for the items that aren't a place to play */
  private fun queueFor(id: String): Pair<List<MediaItem>, Int>? {
    val parts = id.split(":")
    return when (parts[0]) {
      "s" -> parts.getOrNull(1)?.toIntOrNull()?.takeIf { it in 1..114 }?.let { surahItems(it) to 0 }
      "j" -> parts.getOrNull(1)?.toIntOrNull()?.takeIf { it in 1..30 }?.let {
        val (surah, verse) = AutoStore.JUZ_STARTS[it - 1]
        surahItems(surah) to verse - 1
      }
      "v" -> parseVerseId(id)?.let { (surah, verse) -> surahItems(surah) to verse - 1 }
      "resume" -> {
        val (surah, verse) = AutoStore.lastPosition(this) ?: (1 to 1)
        surahItems(surah) to verse - 1
      }
      else -> null
    }
  }

  /** Applies a picked setting and returns the queue to go on with: the current verse, recited the new way */
  private fun applySetting(id: String): Pair<List<MediaItem>, Int> {
    val (kind, value) = id.split(":", limit = 2).let { it[0] to it.getOrElse(1) { "" } }
    when (kind) {
      // Only what the lists offer
      "r" -> if (AutoStore.state(this).reciters.any { it.id == value }) AutoStore.applyCarChange(this, "reciterId", value)
      "p" -> value.toFloatOrNull()?.takeIf { speed -> AutoStore.SPEEDS.any { it == speed } }?.let { AutoStore.applyCarChange(this, "speed", it.toDouble()) }
      "m" -> if (value in AutoStore.MODES) AutoStore.applyCarChange(this, "mode", value)
    }
    applyPlayerSettings()
    refresh()
    publishPlayback()
    val (surah, verse) = parseVerseId(player.currentMediaItem?.mediaId) ?: AutoStore.lastPosition(this) ?: (1 to 1)
    return surahItems(surah) to verse - 1
  }

  private fun normalize(text: String): String = text.lowercase(Locale("tr"))
    .replace('ç', 'c').replace('ş', 's').replace('ğ', 'g').replace('ı', 'i').replace('ö', 'o').replace('ü', 'u')
    .replace('â', 'a').replace('î', 'i').replace('û', 'u').replace("'", "").replace("-", " ").trim()

  /**
   * The item a spoken request means: "Bakara", "Bakara 255", "Yasin suresi", "3. cüz", "cüz 30";
   * nothing recognised (or an empty request, "play something") goes on from the last position.
   */
  private fun searchTarget(query: String): String {
    val state = AutoStore.state(this)
    val q = normalize(query)
    val numbers = Regex("\\d+").findAll(q).map { it.value.toInt() }.toList()
    if (Regex("\\b(cuz|juz)\\b").containsMatchIn(q)) {
      numbers.firstOrNull { it in 1..30 }?.let { return "j:$it" }
    }
    val surah = (1..114).filter { normalize(state.surahName(it)).let { name -> name.isNotEmpty() && q.contains(name) } }
      .maxByOrNull { normalize(state.surahName(it)).length }
    if (surah != null) {
      // A number after the name is the verse: "Bakara 255"
      val verse = numbers.firstOrNull { it in 1..AutoStore.VERSE_COUNTS[surah - 1] }
      return if (verse != null) "v:$surah:$verse" else "s:$surah"
    }
    return "resume"
  }

  /** The buttons on the now playing screen: previous and next surah, repeat the verse, speed */
  private fun updateButtons() {
    val session = session ?: return
    val state = AutoStore.state(this)
    val buttons = ImmutableList.of(
      CommandButton.Builder(CommandButton.ICON_PREVIOUS).setDisplayName(state.label("prevSurah", "Önceki sure"))
        .setSessionCommand(SessionCommand(ACTION_PREV_SURAH, Bundle.EMPTY)).build(),
      CommandButton.Builder(CommandButton.ICON_NEXT).setDisplayName(state.label("nextSurah", "Sonraki sure"))
        .setSessionCommand(SessionCommand(ACTION_NEXT_SURAH, Bundle.EMPTY)).build(),
      CommandButton.Builder(if (state.mode == "loopVerse") CommandButton.ICON_REPEAT_ONE else CommandButton.ICON_REPEAT_OFF)
        .setDisplayName(state.label("repeatVerse", "Ayeti tekrarla"))
        .setSessionCommand(SessionCommand(ACTION_TOGGLE_REPEAT, Bundle.EMPTY)).build(),
      CommandButton.Builder(CommandButton.ICON_PLAYBACK_SPEED).setDisplayName("${state.speed}x")
        .setSessionCommand(SessionCommand(ACTION_CYCLE_SPEED, Bundle.EMPTY)).build(),
    )
    session.setMediaButtonPreferences(buttons)
  }

  private fun skipSurah(delta: Int) {
    val current = parseVerseId(player.currentMediaItem?.mediaId)?.first ?: AutoStore.lastPosition(this)?.first ?: return
    val target = (current + delta).coerceIn(1, 114)
    player.setMediaItems(surahItems(target), 0, 0)
    player.prepare()
    player.play()
  }

  private fun handleAction(action: String) {
    val state = AutoStore.state(this)
    when (action) {
      ACTION_PREV_SURAH -> skipSurah(-1)
      ACTION_NEXT_SURAH -> skipSurah(1)
      ACTION_TOGGLE_REPEAT -> AutoStore.applyCarChange(this, "mode", if (state.mode == "loopVerse") "nextSurah" else "loopVerse")
      ACTION_CYCLE_SPEED -> {
        val index = AutoStore.SPEEDS.indexOfFirst { it == state.speed }
        AutoStore.applyCarChange(this, "speed", AutoStore.SPEEDS[(index + 1) % AutoStore.SPEEDS.size].toDouble())
      }
    }
    applyPlayerSettings()
    refreshCurrentItem()
    refresh()
    publishPlayback()
  }

  /** Plays a verse picked on the phone, the way the car plays a verse it picked: its surah, from that verse */
  private fun playVerse(surah: Int, verse: Int) {
    val (items, index) = queueFor("v:$surah:$verse") ?: return
    applyPlayerSettings()
    player.setMediaItems(items, index, 0)
    player.prepare()
    player.play()
  }

  private fun notifyChanged() {
    updateButtons()
    // Speed or play mode changed on the phone: the car's player follows right away
    if (player.mediaItemCount > 0) {
      applyPlayerSettings()
      refreshCurrentItem()
    }
    val session = session ?: return
    listOf("root", "recents", "saved", "settings", "set:reciter", "set:speed", "set:mode").forEach { session.notifyChildrenChanged(it, Int.MAX_VALUE, null) }
  }

  /**
   * The service is exported for Android Auto, so any app on the phone can ask to connect, and would then read the saved
   * verses and listening history. Only the app itself, the system (trusted controllers: Bluetooth, the lock screen)
   * and the car and assistant apps may.
   */
  private fun mayConnect(session: MediaSession, controller: MediaSession.ControllerInfo): Boolean {
    if (controller.packageName == packageName || controller.isTrusted || session.isMediaNotificationController(controller)) return true
    if (!isCarController(controller) && controller.packageName != ASSISTANT_PACKAGE) return false
    // The name is what the caller says it is; its uid tells whose it really is (absent on some older connections)
    return controller.uid < 0 || packageManager.getPackagesForUid(controller.uid)?.contains(controller.packageName) == true
  }

  private inner class LibraryCallback : MediaLibrarySession.Callback {
    override fun onConnect(session: MediaSession, controller: MediaSession.ControllerInfo): MediaSession.ConnectionResult {
      if (!mayConnect(session, controller)) return MediaSession.ConnectionResult.reject()
      val commands = MediaSession.ConnectionResult.DEFAULT_SESSION_AND_LIBRARY_COMMANDS.buildUpon()
        .add(SessionCommand(ACTION_PREV_SURAH, Bundle.EMPTY))
        .add(SessionCommand(ACTION_NEXT_SURAH, Bundle.EMPTY))
        .add(SessionCommand(ACTION_TOGGLE_REPEAT, Bundle.EMPTY))
        .add(SessionCommand(ACTION_CYCLE_SPEED, Bundle.EMPTY))
        .build()
      if (isCarController(controller)) {
        carControllers.add(controller.packageName + "#" + controller.uid)
        carConnected = true
      }
      return MediaSession.ConnectionResult.AcceptedResultBuilder(session).setAvailableSessionCommands(commands).build()
    }

    override fun onDisconnected(session: MediaSession, controller: MediaSession.ControllerInfo) {
      carControllers.remove(controller.packageName + "#" + controller.uid)
      carConnected = carControllers.isNotEmpty()
    }

    override fun onCustomCommand(
      session: MediaSession, controller: MediaSession.ControllerInfo, customCommand: SessionCommand, args: Bundle,
    ): ListenableFuture<SessionResult> {
      handleAction(customCommand.customAction)
      return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
    }

    override fun onGetLibraryRoot(
      session: MediaLibrarySession, browser: MediaSession.ControllerInfo, params: LibraryParams?,
    ): ListenableFuture<LibraryResult<MediaItem>> {
      val root = MediaItem.Builder()
        .setMediaId("root")
        .setMediaMetadata(MediaMetadata.Builder().setIsBrowsable(true).setIsPlayable(false).build())
        .build()
      // Lists, with the juz as a grid (see entry)
      val rootParams = LibraryParams.Builder().setExtras(Bundle().apply {
        putBoolean(CONTENT_STYLE_SUPPORTED, true)
        putInt(CONTENT_STYLE_BROWSABLE_HINT, CONTENT_STYLE_LIST)
        putInt(CONTENT_STYLE_PLAYABLE_HINT, CONTENT_STYLE_LIST)
      }).build()
      return Futures.immediateFuture(LibraryResult.ofItem(root, rootParams))
    }

    override fun onGetChildren(
      session: MediaLibrarySession, browser: MediaSession.ControllerInfo, parentId: String, page: Int, pageSize: Int, params: LibraryParams?,
    ): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> {
      val all = children(parentId)
      val from = (page * pageSize).coerceAtMost(all.size)
      val to = if (pageSize <= 0) all.size else (from + pageSize).coerceAtMost(all.size)
      return Futures.immediateFuture(LibraryResult.ofItemList(ImmutableList.copyOf(all.subList(from, to)), params))
    }

    override fun onGetItem(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, mediaId: String): ListenableFuture<LibraryResult<MediaItem>> {
      val state = AutoStore.state(this@AutoPlaybackService)
      val item = parseVerseId(mediaId)?.let { (surah, verse) -> verseItem(state, surah, verse) }
        ?: children("root").firstOrNull { it.mediaId == mediaId }
      return Futures.immediateFuture(if (item != null) LibraryResult.ofItem(item, null) else LibraryResult.ofError(LibraryResult.RESULT_ERROR_BAD_VALUE))
    }

    override fun onSetMediaItems(
      mediaSession: MediaSession, controller: MediaSession.ControllerInfo, mediaItems: MutableList<MediaItem>, startIndex: Int, startPositionMs: Long,
    ): ListenableFuture<MediaSession.MediaItemsWithStartPosition> {
      val first = mediaItems.firstOrNull() ?: return super.onSetMediaItems(mediaSession, controller, mediaItems, startIndex, startPositionMs)
      // "Hey Google, play ...": the query comes in the request metadata of an item without an id
      val query = first.requestMetadata.searchQuery
      val id = if (first.mediaId.isEmpty() && query != null) searchTarget(query) else first.mediaId
      val isSetting = id.length > 1 && id[1] == ':' && id[0] in "rpm"
      val queue = queueFor(id) ?: (if (isSetting) applySetting(id) else null)
        ?: return super.onSetMediaItems(mediaSession, controller, mediaItems, startIndex, startPositionMs)
      applyPlayerSettings()
      return Futures.immediateFuture(MediaSession.MediaItemsWithStartPosition(queue.first, queue.second, C.TIME_UNSET))
    }
  }

  companion object {
    private const val ARTWORK_URL = "https://kuran360.com/favicon.png"
    /** The now playing line is one line wide; a longer translation is cut anyway */
    private const val MEAL_SNIPPET_LENGTH = 140
    private const val LIST_SNIPPET_LENGTH = 90
    private const val MAX_SAVED = 100

    private const val EXTRA_SPEED = "speed"
    private val NETWORK_ERRORS = setOf(
      PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED,
      PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT,
    )
    private const val ACTION_PREV_SURAH = "expo.modules.androidauto.PREV_SURAH"
    private const val ACTION_NEXT_SURAH = "expo.modules.androidauto.NEXT_SURAH"
    private const val ACTION_TOGGLE_REPEAT = "expo.modules.androidauto.TOGGLE_REPEAT"
    private const val ACTION_CYCLE_SPEED = "expo.modules.androidauto.CYCLE_SPEED"

    // Android Auto's content style hints (androidx.media MediaConstants)
    private const val CONTENT_STYLE_SUPPORTED = "android.media.browse.CONTENT_STYLE_SUPPORTED"
    private const val CONTENT_STYLE_BROWSABLE_HINT = "android.media.browse.CONTENT_STYLE_BROWSABLE_HINT"
    private const val CONTENT_STYLE_PLAYABLE_HINT = "android.media.browse.CONTENT_STYLE_PLAYABLE_HINT"
    private const val CONTENT_STYLE_LIST = 1
    private const val CONTENT_STYLE_GRID = 2

    private var instance: AutoPlaybackService? = null

    /** Android Auto (phone projection) and Android Automotive's media apps */
    private val CAR_PACKAGES = setOf("com.google.android.projection.gearhead", "com.google.android.carassistant", "com.android.car.media")

    private const val ASSISTANT_PACKAGE = "com.google.android.googlequicksearchbox"

    private fun isCarController(controller: MediaSession.ControllerInfo): Boolean =
      controller.packageName in CAR_PACKAGES || controller.packageName.startsWith("com.android.car.")

    /** Car controllers connected now (package#uid); touched on the main thread only */
    private val carControllers = HashSet<String>()

    /** A car is connected to the session; read from the expo module queue */
    @Volatile
    private var carConnected = false

    /** True while the service runs and a car is connected to it: the phone then plays through the car's player */
    fun isCarActive(): Boolean = instance != null && carConnected

    private fun onMain(block: AutoPlaybackService.() -> Unit) {
      android.os.Handler(android.os.Looper.getMainLooper()).post { instance?.block() }
    }

    /** The phone starts a verse while the car is connected: it plays in the car's player, from that verse on */
    fun playOnCar(surah: Int, verse: Int) {
      if (surah !in 1..114 || verse !in 1..AutoStore.VERSE_COUNTS[surah - 1]) return
      onMain { playVerse(surah, verse) }
    }

    /** Next or previous verse in the car's queue (the phone's audio bar) */
    fun skipVerse(forward: Boolean) {
      onMain { if (forward) player.seekToNextMediaItem() else player.seekToPreviousMediaItem() }
    }

    /** What the car plays: surah, verse and isPlaying; null when nothing is queued. Written on the main thread. */
    @Volatile
    private var lastPlayback: Map<String, Any?>? = null

    /** Set by AndroidAutoModule while JS listens; gets the playback (an empty map when there is none) on every change */
    @Volatile
    var playbackListener: ((Map<String, Any?>) -> Unit)? = null

    fun currentPlayback(): Map<String, Any?>? = lastPlayback

    /** The phone starts its own playback: the car's player pauses (on the main thread, where the player lives) */
    fun pausePlayback() {
      android.os.Handler(android.os.Looper.getMainLooper()).post { instance?.player?.pause() }
    }

    /** Play pressed on the phone while it shows what the car plays */
    fun resumePlayback() {
      android.os.Handler(android.os.Looper.getMainLooper()).post { instance?.player?.play() }
    }

    /** The app sent a new state: the car's lists are rebuilt */
    // Called from the expo module queue; Media3 session and player must be touched on the main thread
    fun refresh() {
      android.os.Handler(android.os.Looper.getMainLooper()).post { instance?.notifyChanged() }
    }
  }
}
