import React from 'react';
import { getVerseAudioUrl } from '../../../src/utils/audioUrls';
import { configureAudioMode } from '../../../src/services/audioMode';
import { AudioPlayer, loadPlayer, onStatus, releasePlayer } from '../../../src/services/audioPlayer';

/** Latest playback position of the verse being recited, for the word highlight (kept out of state: it changes every 250 ms) */
export interface PlaybackPosition {
  verse: number;
  positionMs: number;
  /** Date.now() when positionMs was reported, so the reader can extrapolate between reports */
  at: number;
  playing: boolean;
}

const LOAD_TIMEOUT_MS = 15000;
const UPDATE_INTERVAL_MS = 250;

const load = (surahNumber: number, verseNumber: number, reciterFolder: string) =>
  loadPlayer(getVerseAudioUrl(surahNumber, verseNumber, reciterFolder), { timeoutMs: LOAD_TIMEOUT_MS, updateIntervalMs: UPDATE_INTERVAL_MS });

/**
 * Plays one surah verse after verse. The next verse is loaded while the current one plays so the gap
 * stays short; reaching the last verse stops playback.
 */
export function useSurahPlayback(surahNumber: number, verseCount: number, reciterFolder: string) {
  const [current, setCurrent] = React.useState<number | null>(null);
  const [playing, setPlaying] = React.useState(false);
  const [loading, setLoading] = React.useState(false);

  const playerRef = React.useRef<AudioPlayer | null>(null);
  const nextRef = React.useRef<{ verse: number; promise: Promise<AudioPlayer> } | null>(null);
  const unsubscribeRef = React.useRef<(() => void) | null>(null);
  // Bumped on every start/stop so callbacks of an older run do nothing
  const runRef = React.useRef(0);
  const positionRef = React.useRef<PlaybackPosition | null>(null);
  // Pause pressed while the next verse was still loading
  const pausedRef = React.useRef(false);

  const releaseAll = React.useCallback(() => {
    unsubscribeRef.current?.();
    unsubscribeRef.current = null;
    releasePlayer(playerRef.current);
    playerRef.current = null;
    const next = nextRef.current;
    nextRef.current = null;
    next?.promise.then(releasePlayer, () => undefined);
  }, []);

  const stop = React.useCallback(() => {
    runRef.current += 1;
    releaseAll();
    setPlaying(false);
    setLoading(false);
    positionRef.current = null;
    setCurrent(null);
  }, [releaseAll]);

  const playVerse = React.useCallback(async (verse: number, run: number) => {
    setCurrent(verse);
    setLoading(true);
    try {
      const pending = nextRef.current?.verse === verse ? nextRef.current.promise : load(surahNumber, verse, reciterFolder);
      nextRef.current = null;
      const player = await pending;
      if (run !== runRef.current) { releasePlayer(player); return; }

      releasePlayer(playerRef.current);
      unsubscribeRef.current?.();
      playerRef.current = player;
      setLoading(false);
      setPlaying(!pausedRef.current);
      if (!pausedRef.current) player.play();

      if (verse < verseCount) {
        const promise = load(surahNumber, verse + 1, reciterFolder);
        promise.catch(() => undefined);
        nextRef.current = { verse: verse + 1, promise };
      }

      const subscription = onStatus(player, status => {
        if (run !== runRef.current) return;
        positionRef.current = { verse, positionMs: status.currentTime * 1000, at: Date.now(), playing: status.playing };
        if (!status.didJustFinish) return;
        subscription.remove();
        if (verse < verseCount) void playVerse(verse + 1, run);
        else stop();
      });
      unsubscribeRef.current = () => subscription.remove();
    } catch {
      if (run === runRef.current) stop();
    }
  }, [surahNumber, verseCount, reciterFolder, stop]);

  /** Starts at `verse`, or pauses/resumes when that verse is already the current one */
  const toggleFrom = React.useCallback((verse: number) => {
    const player = playerRef.current;
    if ((player || loading) && current === verse) {
      pausedRef.current = playing;
      if (playing) { player?.pause(); setPlaying(false); } else { player?.play(); setPlaying(true); }
      return;
    }
    pausedRef.current = false;
    runRef.current += 1;
    releaseAll();
    void configureAudioMode().finally(() => playVerse(verse, runRef.current));
  }, [current, playing, loading, releaseAll, playVerse]);

  /** The remote's play/pause key: pauses or resumes, or starts from `fallbackVerse` when nothing is playing */
  const togglePlayPause = React.useCallback((fallbackVerse: number) => {
    toggleFrom(current ?? fallbackVerse);
  }, [current, toggleFrom]);

  // A different reciter ends the current recitation; so does leaving the screen
  React.useEffect(() => stop, [stop, reciterFolder]);

  return { current, playing, loading, positionRef, toggleFrom, togglePlayPause, stop };
}
