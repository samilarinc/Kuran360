package expo.modules.androidauto

import android.app.Activity
import android.app.SearchManager
import android.content.ComponentName
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.WindowManager
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture

/**
 * "Hey Google, play ... on Kuran360" on the phone: Google starts this activity with the request. It is invisible,
 * hands the request to AutoPlaybackService and stays until the recitation starts, since Android lets a service
 * start playing (a foreground service) only while the app is on the screen.
 */
class VoicePlayActivity : Activity() {
  private var controller: ListenableFuture<MediaController>? = null
  private val handler = Handler(Looper.getMainLooper())

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    window.addFlags(WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) setShowWhenLocked(true)
    handler.postDelayed({ finish() }, TIMEOUT_MS)

    val query = intent.getStringExtra(SearchManager.QUERY).orEmpty()
    val token = SessionToken(this, ComponentName(this, AutoPlaybackService::class.java))
    val future = MediaController.Builder(this, token).buildAsync()
    controller = future
    future.addListener({
      val player = runCatching { future.get() }.getOrNull()
      if (player == null) finish() else play(player, query)
    }, mainExecutorCompat())
  }

  private fun play(player: MediaController, query: String) {
    player.addListener(object : Player.Listener {
      override fun onIsPlayingChanged(isPlaying: Boolean) {
        if (isPlaying) finish()
      }

      override fun onPlayerError(error: PlaybackException) = finish()
    })
    // Already reciting: stopped first, so that the change to playing is the new request's
    player.pause()
    player.setMediaItem(
      MediaItem.Builder().setRequestMetadata(MediaItem.RequestMetadata.Builder().setSearchQuery(query).build()).build(),
    )
    player.prepare()
    player.play()
  }

  private fun mainExecutorCompat() = java.util.concurrent.Executor { handler.post(it) }

  override fun onDestroy() {
    handler.removeCallbacksAndMessages(null)
    controller?.let(MediaController::releaseFuture)
    super.onDestroy()
  }

  companion object {
    private const val TIMEOUT_MS = 10_000L
  }
}
