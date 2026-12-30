import { logListen } from '@/services/activityLog';
import { useState, useEffect, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Verse as VerseType, AudioState } from '@/types';
import { loadSurah } from '@/data/quranData';
import { useSettings } from '@/contexts/SettingsContext';
import logger from '@/utils/logger';
import { getPageAudioUrl, getSurahAudioUrl, getVerseAudioUrl } from '@/utils/audioUrls';
import { getPageVerseIndex, getPageVerseStarts, getVerseIndexAfterBreak, getVerseStepIndex } from '@/utils/pageAudio';
import { steadyPosition } from '@/utils/playbackFollow';
import { getPageVerseShares } from '@/services/pageAudio';
import { getSurahVerseTimings } from '@/services/surahAudio';
import { getDownloadedFiles, hasPageSurahDownloaded, loadOfflineAudio, resolveVerseAudio } from '@/services/offlineAudio';
import { createListenMeter } from '@/utils/listenMeter';
import { verseFileId } from '@/utils/offlineAudioUnits';
import { getPageForVerse, getSurahVerseCount, getVerseRangesForPage, pageEndsSurah, TOTAL_MUSHAF_PAGES } from '@/data/pageMapping';
import { hasContinuousPageAudio } from '@/constants/reciters';
import { getSurahNameByNumber } from '@/utils/surahName';
import {
  RepeatPlan, RepeatPosition, RepeatSession, getFirstRepeatPosition, getJumpPosition, getNextRepeatPosition,
  getSkipBackPosition, getSkipForwardPosition, getPositionInChangedPlan, normalizeRepeatPlan,
} from '@/utils/repeatSequence';
import {
  AudioPlayer, LockScreenCommand, PlayerStatus, loadPlayer, onLockScreenCommand, onStatus, releasePlayer, showOnLockScreen,
  updateLockScreenTitle,
} from '@/services/audioPlayer';

// Next verse starts this long before the current one ends. Every file opens with ~35 ms of
// silence, so the overlap only covers the player's own start-up latency.
const OVERLAP_LEAD_MS = 60;
// The previous sound is unloaded when it reports its end; this only catches one that never does (stalled, paused)
const OVERLAP_UNLOAD_FALLBACK_MS = 8000;
// The next verse's early start is armed only this close to the end: the reported duration of a VBR file can be
// off, so a timer set from the very start would fire at the wrong moment, while the live position stays honest
const EARLY_START_WINDOW_MS = 400;
// How often the player reports its position (word highlighting follows it)
const POSITION_UPDATE_INTERVAL_MS = 100;
// A verse file that hasn't loaded by then counts as failed, so a stalled download can't hang playback
const LOAD_TIMEOUT_MS = 15000;
// A failed load is tried this many more times (after a short pause) before playback stops with an error
const LOAD_RETRIES = 1;
const RETRY_DELAY_MS = 1000;

// "Previous" restarts the verse when it has played longer than this, otherwise goes to the verse before
const RESTART_THRESHOLD_SECONDS = 3;

// Verse files play from their downloaded copy when there is one (offline reciter downloads); callers keep using
// the URL, so the preload cache stays keyed by it
const createSoundWithTimeout = async (uri: string, rate?: number) =>
  loadPlayer(await resolveVerseAudio(uri), { timeoutMs: LOAD_TIMEOUT_MS, updateIntervalMs: POSITION_UPDATE_INTERVAL_MS, rate });

type PositionListener = (verseId: string, positionMillis: number) => void;

/** A verse by its place in the Quran */
type VerseRef = { surahNumber: number; number: number };

/** The rest of a page whose recording broke off, read from verse files before going back to page recordings */
type PageTail = { page: number; verses: VerseType[] };

const lastVerseOfPage = (pageNumber: number): VerseRef => {
  const [surahNumber, , number] = getVerseRangesForPage(pageNumber).slice(-1)[0];
  return { surahNumber, number };
};

// After a seek, statuses that still report the old position are ignored until it lands (or for this long at most)
const SEEK_SETTLE_MS = 1500;
const SEEK_GIVE_UP_MS = 4000;
// A seek may land this far short of the verse's start; read as is, it would show the verse before for a moment
const SEEK_SHORT_MS = 250;

/** The verses of a mushaf page, in order */
const loadPageVerses = async (pageNumber: number): Promise<VerseType[]> => {
  const verses: VerseType[] = [];
  for (const [surahNumber, fromVerse, toVerse] of getVerseRangesForPage(pageNumber)) {
    const surah = await loadSurah(surahNumber);
    if (surah) verses.push(...surah.verses.filter(v => v.number >= fromVerse && v.number <= toVerse));
  }
  return verses;
};

export const useAudioPlayer = () => {
  const { settings, availableReciters } = useSettings();
  const { t } = useTranslation();
  const settingsRef = useRef(settings);
  const availableRecitersRef = useRef(availableReciters);
  availableRecitersRef.current = availableReciters;
  const [audioState, setAudioState] = useState<AudioState>({
    isPlaying: false,
    currentVerse: null,
    duration: 0,
    position: 0,
    isLoading: false,
  });
  const [sound, setSound] = useState<AudioPlayer | null>(null);
  const [_allVerses, setAllVerses] = useState<VerseType[]>([]);
  // Keep a ref in sync with allVerses to avoid stale closures inside audio callbacks
  const allVersesRef = useRef<VerseType[]>([]);
  // Protect cross-surah transitions from being overwritten by UI updates
  const pendingSurahRef = useRef<number | null>(null);
  // Cancel token for current playback session; increment to invalidate pending timers/callbacks
  const playTokenRef = useRef(0);
  // A surah's verses loaded only for a verse asked for on its own; such a verse still ends playback when replayed
  const singleListRef = useRef<VerseType[] | null>(null);
  // Pause pressed while the next sound was still loading: it is attached without being started
  const pausedRef = useRef(false);

  // Current sound as a ref, so audio callbacks never see a stale `sound` state
  const soundRef = useRef<AudioPlayer | null>(null);
  // Status / lock screen listeners of the current sound, removed when another sound takes over
  const detachRef = useRef<(() => void) | null>(null);
  // Lets replayVerse start the current sound's finish handling over
  const rearmRef = useRef<(() => void) | null>(null);
  // Verse of the current sound, for the media notification's previous/next buttons
  const currentVerseRef = useRef<VerseType | null>(null);
  // Page being read from a whole-page file (playPage); null in verse-by-verse playback
  const pageRef = useRef<number | null>(null);
  // Where that page starts in the file being played (ms): 0 for a page file, the first verse's start in a surah file
  const pageStartMsRef = useRef(0);
  // Set while playVerse reads the rest of a page whose recording broke off
  const pageTailRef = useRef<PageTail | null>(null);
  // Goes a verse back or on in the page or surah file being played; false when its verse times aren't known
  const stepVerseInFileRef = useRef<(command: LockScreenCommand) => boolean>(() => false);
  // Latest previous/next handler; the notification listener calls it through this ref
  const lockCommandRef = useRef<(command: LockScreenCommand) => void>(() => { });
  // Set while the next verse is started just before the current one ends (see OVERLAP_LEAD_MS)
  const overlapNextRef = useRef(false);
  // Upcoming verse audio, keyed by URI (so a reciter change never hits a stale entry).
  // Promises, so a transition can wait for an in-flight preload instead of downloading again.
  const preloadCache = useRef<Map<string, Promise<AudioPlayer | null>>>(new Map());

  // Position ticks go straight to subscribers instead of through audioState, so only the
  // components that follow the recitation re-render ten times a second
  const positionListenersRef = useRef<Set<PositionListener>>(new Set());
  const subscribeToPosition = useCallback((listener: PositionListener) => {
    positionListenersRef.current.add(listener);
    return () => { positionListenersRef.current.delete(listener); };
  }, []);

  // Verse repeat session: a range within one surah, each verse N times, the whole range M rounds
  // (sequencing in utils/repeatSequence). Overrides the play mode while active.
  const repeatRef = useRef<{ surah: number; plan: RepeatPlan; position: RepeatPosition } | null>(null);
  // The same, as state for the UI (audio bar status, repeat sheet)
  const [repeatSession, setRepeatSession] = useState<RepeatSession | null>(null);
  // Silent pause between repeat plays: `proceed` starts the next play, `timer` is null while paused
  const gapRef = useRef<{ proceed: () => void; timer: ReturnType<typeof setTimeout> | null } | null>(null);

  const publishRepeat = (waiting = false) => {
    const repeat = repeatRef.current;
    setRepeatSession(repeat ? { ...repeat, waiting } : null);
  };
  const clearGap = () => {
    if (gapRef.current?.timer) clearTimeout(gapRef.current.timer);
    gapRef.current = null;
  };
  const endRepeat = () => {
    clearGap();
    repeatRef.current = null;
    setRepeatSession(null);
  };

  // Keep settings ref updated
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  // Update playback rate when settings change with debounce
  useEffect(() => {
    if (sound) {
      const timeoutId = setTimeout(async () => {
        try {
          sound.setPlaybackRate(settings.playbackRate);
        } catch (error) {
          console.error('Error updating playback rate:', error);
        }
      }, 150); // Increased debounce to 150ms for better audio stability

      return () => clearTimeout(timeoutId);
    }
  }, [settings.playbackRate, sound]);

  useEffect(() => {
    soundRef.current = sound;
  }, [sound]);

  // Sounds are unloaded explicitly in playVerse/stop (an overlapping tail must be allowed to finish)
  useEffect(() => () => {
    detachRef.current?.();
    releasePlayer(soundRef.current);
    if (gapRef.current?.timer) clearTimeout(gapRef.current.timer);
  }, []);

  // Clean up preloaded audio cache
  useEffect(() => {
    const cache = preloadCache.current;
    return () => {
      // Clean up all preloaded sounds on unmount
      cache.forEach(pending => pending.then(releasePlayer).catch(() => { }));
      cache.clear();
    };
  }, []);

  // Helper function to get audio URI for a verse. Reads refs: audio callbacks outlive the render that created them
  const getAudioUri = (verse: VerseType) => {
    const selectedReciter = availableRecitersRef.current.find(r => r.id === settingsRef.current.selectedReciter);
    return getVerseAudioUrl(verse.surahNumber, verse.number, selectedReciter?.folder);
  };

  // Start downloading a verse's audio in the background (no-op if already cached / in flight)
  const preloadVerse = (verse: VerseType) => preloadUri(getAudioUri(verse));

  const preloadUri = (uri: string) => {
    if (preloadCache.current.has(uri)) return;

    const pending = createSoundWithTimeout(uri)
      .catch(error => {
        logger.debug(`Failed to preload verse audio: ${uri} ${error}`);
        preloadCache.current.delete(uri);
        return null;
      });
    preloadCache.current.set(uri, pending);
    logger.debug(`Preloading verse: ${uri}`);

    // Keep only a few recent entries
    if (preloadCache.current.size > 3) {
      const oldestKey = preloadCache.current.keys().next().value as string;
      preloadCache.current.get(oldestKey)?.then(releasePlayer).catch(() => { });
      preloadCache.current.delete(oldestKey);
    }
  };

  // Takes a preloaded (or still loading) sound out of the cache; null on a miss
  const takePreloaded = (verse: VerseType): Promise<AudioPlayer | null> => takePreloadedUri(getAudioUri(verse));

  const takePreloadedUri = async (uri: string): Promise<AudioPlayer | null> => {
    const pending = preloadCache.current.get(uri);
    if (!pending) return null;
    preloadCache.current.delete(uri);
    return pending;
  };

  /** The verse after `verse` in a page's tail; null when the page, or the surah reading is to stop at, ends with it */
  const getTailVerseAfter = (tail: PageTail, verse: VerseType): VerseType | null => {
    if (settingsRef.current.pagePlayMode === 'stopAtSurah' && verse.number === getSurahVerseCount(verse.surahNumber)) return null;
    return tail.verses[tail.verses.findIndex(v => v.id === verse.id) + 1] ?? null;
  };

  /** A page has been read to its end: the next page, the same one again or nothing, by the page play mode */
  const goOnAfterPage = (pageNumber: number, surahEnded: boolean) => {
    const mode = settingsRef.current.pagePlayMode;
    if (mode === 'loopPage') void playPage(pageNumber);
    else if ((mode === 'continue' || (mode === 'stopAtSurah' && !surahEnded)) && pageNumber < TOTAL_MUSHAF_PAGES) void playPage(pageNumber + 1);
    else void stop();
  };

  /**
   * The verse that will play after `verse` finishes, mirroring the finish handler below
   * (repeat session > loopVerse > autoplay > end-of-surah mode). Used to preload its audio.
   * Returns null when nothing follows or it isn't loaded yet (next surah is handled separately).
   */
  const getUpcomingVerse = (verse: VerseType): VerseType | null => {
    if (pageTailRef.current) return getTailVerseAfter(pageTailRef.current, verse);
    const versesArr = allVersesRef.current;
    const findInSurah = (num: number) => versesArr.find(v => v.surahNumber === verse.surahNumber && v.number === num) ?? null;

    const repeat = repeatRef.current;
    if (repeat) {
      const next = getNextRepeatPosition(repeat.plan, repeat.position);
      if (!next) return null;
      return next.verse === verse.number ? verse : findInSurah(next.verse);
    }

    const mode = settingsRef.current.audioPlayMode;
    if (mode === 'loopVerse') return verse;

    const idx = versesArr.findIndex(v => v.id === verse.id);
    if (idx === -1) return null;
    if (idx < versesArr.length - 1) return settingsRef.current.autoplayEnabled ? versesArr[idx + 1] : null;
    if (mode === 'loopSurah') return versesArr[0] ?? null;
    return null;
  };

  // Preload whatever plays next, including verse 1 of the next surah in 'nextSurah' mode
  const preloadUpcoming = (verse: VerseType) => {
    const upcoming = getUpcomingVerse(verse);
    if (upcoming) {
      // Repeating the same verse replays the current sound; nothing to download
      if (upcoming.id !== verse.id) preloadVerse(upcoming);
      return;
    }
    if (pageTailRef.current) return;
    const versesArr = allVersesRef.current;
    const isLastVerse = versesArr.length > 0 && versesArr[versesArr.length - 1].id === verse.id;
    if (!repeatRef.current && isLastVerse && settingsRef.current.audioPlayMode === 'nextSurah' && verse.surahNumber < 114) {
      loadSurah(verse.surahNumber + 1)
        .then(next => { if (next?.verses[0]) preloadVerse(next.verses[0]); })
        .catch(() => { });
    }
  };

  // Restart the current sound from the beginning (loopVerse / repeat session) without reloading
  const replayVerse = async (verse: VerseType) => {
    const current = soundRef.current;
    if (!current) return playVerse(verse);
    try {
      rearmRef.current?.();
      await current.seekTo(0);
      if (!pausedRef.current) current.play();
      preloadUpcoming(verse);
    } catch {
      await playVerse(verse);
    }
  };

  const setVersesForAutoplay = (verses: VerseType[]) => {
    const targetSurah = verses[0]?.surahNumber;
    const playingSurah = audioState.currentVerse?.surahNumber;
    const pending = pendingSurahRef.current;

    logger.debug('🔄 setVersesForAutoplay called:', {
      targetSurah,
      playingSurah,
      pendingTransition: pending,
      versesCount: verses.length,
      stackTrace: new Error().stack?.split('\n')[1]?.trim()
    });

    // Accept if:
    // - No audio is playing and no pending transition
    // - We are transitioning and this update matches the pending target
    // - We are not transitioning and this update matches the currently playing surah
    const canAccept = (!playingSurah && !pending)
      || (pending !== null && targetSurah === pending)
      || (pending === null && playingSurah === targetSurah);

    if (canAccept) {
      logger.debug('✅ setVersesForAutoplay ACCEPTED for surah', targetSurah);
      setAllVerses(verses);
      allVersesRef.current = verses;
    } else {
      logger.debug('❌ setVersesForAutoplay REJECTED:', {
        playingSurah,
        targetSurah,
        pendingTransition: pending,
      });
    }
  };

  const playNextVerse = (currentVerse?: VerseType) => {
    // Use the passed verse or fall back to state
    const verseToUse = currentVerse || audioState.currentVerse;
    logger.debug(`Attempting to play next verse. Current verse ID: ${verseToUse?.id}`);

    // Use ref to get current settings value (avoid closure issues)
    const versesArr = allVersesRef.current;
    if (!settingsRef.current.autoplayEnabled || !verseToUse || !versesArr.length) {
      logger.debug('Autoplay conditions not met:', {
        autoplayEnabled: settingsRef.current.autoplayEnabled,
        hasCurrentVerse: !!verseToUse,
        hasAllVerses: versesArr.length > 0
      });
      return;
    }

    const currentIndex = versesArr.findIndex(v => v.id === verseToUse.id);
    const nextIndex = currentIndex + 1;
    logger.debug(`Autoplay: Current index ${currentIndex}, moving to next index ${nextIndex}`);

    // If current verse is not in the allVerses array (index -1), don't try to play next
    if (currentIndex === -1) {
      logger.debug('Current verse not found in allVerses array, skipping autoplay');
      return;
    }

    if (nextIndex < versesArr.length) {
      const nextVerse = versesArr[nextIndex];
      logger.debug(`Next verse found: ${nextVerse.id} (Surah ${nextVerse.surahNumber}, Verse ${nextVerse.number})`);
      void playVerse(nextVerse);
    } else {
      logger.debug('Reached end of surah');
      const mode = settingsRef.current.audioPlayMode;
      if (mode === 'loopSurah') {
        const firstVerse = versesArr[0];
        logger.debug('Looping surah from the beginning');
        void playVerse(firstVerse);
      } else if (mode === 'nextSurah') {
        const currentSurah = verseToUse.surahNumber;
        const nextSurah = currentSurah + 1;
        if (nextSurah <= 114) {
          // Build a verse object for 1st verse of next surah using existing data if present; otherwise, minimal stub until load
          const firstOfNext = versesArr.find(v => v.surahNumber === nextSurah && v.number === 1);
          if (firstOfNext) {
            logger.debug('Continuing to next surah, verse 1');
            void playVerse(firstOfNext);
          } else {
            // Load next surah verses and continue
            void (async () => {
              try {
                // Keep UI visible while fetching next surah
                const myToken = playTokenRef.current;
                pausedRef.current = false;
                setAudioState(prev => ({ ...prev, isPlaying: true, isLoading: true }));
                logger.debug('Loading next surah', nextSurah, 'for continuous playback');
                pendingSurahRef.current = nextSurah;
                const loaded = await loadSurah(nextSurah);
                if (myToken !== playTokenRef.current) return;
                if (loaded && loaded.verses.length > 0) {
                  setAllVerses(loaded.verses);
                  allVersesRef.current = loaded.verses;
                  await playVerse(loaded.verses[0], { keepPause: true });
                  pendingSurahRef.current = null;
                } else {
                  logger.debug('Failed to load next surah or no verses; stopping');
                  pendingSurahRef.current = null;
                  void stop();
                }
              } catch (e) {
                console.error('Error loading next surah:', e);
                pendingSurahRef.current = null;
                void stop();
              }
            })();
          }
        } else {
          logger.debug('No next surah exists; stopping');
          void stop();
        }
      } else if (mode === 'stopAtEnd') {
        logger.debug('Stopping at end of surah per mode');
        void stop();
      } else if (mode === 'loopVerse') {
        const firstVerse = versesArr[currentIndex];
        logger.debug('Looping current verse');
        void playVerse(firstVerse);
      } else {
        void stop();
      }
    }
  };

  /**
   * `keepPause`: this goes on with a load already under way, so a pause pressed during it still holds.
   * `single`: the verse was asked for on its own; when its surah's verses aren't the loaded list, playback ends with it.
   * `pageTail`: the verse belongs to a page being read; its other verses and the page play mode decide what follows.
   */
  const playVerse = async (
    verse: VerseType,
    { keepPause = false, single = false, pageTail = null }: { keepPause?: boolean; single?: boolean; pageTail?: PageTail | null } = {},
  ) => {
    try {
      // Start a new play session; invalidate previous timers/callbacks
      const myToken = ++playTokenRef.current;
      clearGap();
      pageRef.current = null;
      pageTailRef.current = pageTail;
      if (!keepPause) pausedRef.current = false;
      setAudioState(prev => ({ ...prev, isPlaying: !pausedRef.current, isLoading: true, loadError: false, page: null }));

      // Stop the previous sound without waiting for it; the next one starts loading right away.
      // When started early (overlap), the previous verse plays its last few ms to the end first.
      // It is released only once this one has taken over the media notification (or this one fails),
      // so the notification and its foreground service stay up between verses.
      const overlap = overlapNextRef.current;
      overlapNextRef.current = false;
      const previous = soundRef.current;
      detachRef.current?.();
      detachRef.current = null;
      rearmRef.current = null;
      if (previous && !overlap) previous.pause();
      soundRef.current = null;
      let previousReleased = !previous;
      const releasePrevious = () => {
        if (previousReleased) return;
        previousReleased = true;
        if (!overlap) {
          releasePlayer(previous);
          return;
        }
        // The tail plays to its real end, whatever the file's duration claimed
        let unloaded = false;
        const unload = () => {
          if (unloaded) return;
          unloaded = true;
          clearTimeout(fallback);
          tailSubscription?.remove();
          releasePlayer(previous);
        };
        const fallback = setTimeout(unload, OVERLAP_UNLOAD_FALLBACK_MS);
        let tailSubscription: { remove: () => void } | null = null;
        try {
          tailSubscription = onStatus(previous!, status => { if (status.didJustFinish) unload(); });
        } catch {
          unload();
        }
      };

      try {
        const audioUri = getAudioUri(verse);
        const rate = settingsRef.current.playbackRate;

        // Autoplay, repeats and the lock screen's next/previous go through the verse's surah
        const inList = allVersesRef.current.some(v => v.id === verse.id);
        const listed = inList && allVersesRef.current !== singleListRef.current;
        if (!inList) {
          const surah = await loadSurah(verse.surahNumber).catch(() => null);
          if (myToken !== playTokenRef.current) return;
          if (surah) {
            setAllVerses(surah.verses);
            allVersesRef.current = surah.verses;
            if (single) singleListRef.current = surah.verses;
          }
        }
        const endsHere = () => single && !listed && !repeatRef.current && settingsRef.current.audioPlayMode !== 'loopVerse';

        // Preloaded (or still preloading) sound for this verse, if any
        let newSound = await takePreloaded(verse);
        if (myToken !== playTokenRef.current) {
          releasePlayer(newSound);
          return;
        }

        if (newSound) {
          logger.debug(`Using preloaded audio for verse: ${audioUri}`);
          try {
            newSound.setPlaybackRate(rate);
            if (!pausedRef.current) newSound.play();
          } catch (error) {
            // The preloaded player broke while waiting (e.g. its connection dropped); load the file again
            logger.debug(`Preloaded audio unusable, reloading: ${audioUri} ${error}`);
            releasePlayer(newSound);
            newSound = null;
          }
        }

        if (!newSound) {
          logger.debug(`Loading audio from: ${audioUri}`);
          // A missing file rejects here, so no separate HEAD request is needed
          for (let attempt = 0; !newSound; attempt++) {
            try {
              newSound = await createSoundWithTimeout(audioUri, rate);
            } catch (error) {
              if (myToken !== playTokenRef.current) return;
              if (attempt >= LOAD_RETRIES) {
                logger.warn(`Audio could not be loaded: ${audioUri}`, error);
                failPlayback(verse);
                return;
              }
              await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS));
              if (myToken !== playTokenRef.current) return;
            }
          }
          // A newer play/stop happened while this was loading
          if (myToken !== playTokenRef.current) {
            releasePlayer(newSound);
            return;
          }
          if (!pausedRef.current) newSound.play();
        }

        soundRef.current = newSound;
        currentVerseRef.current = verse;
        setSound(newSound);

        // Media notification / lock screen: takes over from the previous verse's sound, then that one goes
        const reciterName = availableRecitersRef.current.find(r => r.id === settingsRef.current.selectedReciter)?.name;
        const translation = verse.allTranslations?.[settingsRef.current.favoriteTranslation] || verse.translation;
        showOnLockScreen(newSound, `${getSurahNameByNumber(t, verse.surahNumber)} ${verse.number}`, reciterName, translation);
        releasePrevious();

        // Starts the next verse OVERLAP_LEAD_MS before this one ends, so there is no audible gap.
        // A timer (re-synced on every status update) avoids needing very frequent status updates.
        let startedEarly = false;
        let earlyTimer: ReturnType<typeof setTimeout> | null = null;
        let buffering = false;
        let durationMillis = 0;
        // Once per play-through, whether the end or the early start of the next verse gets there first
        let logged = false;
        const logOnce = () => {
          if (logged) return;
          logged = true;
          logListen(verse.surahNumber, durationMillis / 1000);
        };
        const clearEarlyTimer = () => {
          if (earlyTimer) clearTimeout(earlyTimer);
          earlyTimer = null;
        };
        const startNextEarly = () => {
          earlyTimer = null;
          if (startedEarly || myToken !== playTokenRef.current) return;
          // A pause between repeat plays must follow the end, not overlap it
          if (repeatRef.current && repeatRef.current.plan.gapMs > 0) return;
          // Only for a different verse; repeats replay this same sound after it finishes
          if (endsHere()) return;
          const upcoming = getUpcomingVerse(verse);
          if (!upcoming || upcoming.id === verse.id) return;
          // Stalled on the network: the next status update re-arms it once the sound is moving again
          if (buffering) return;
          startedEarly = true;
          logOnce();
          overlapNextRef.current = true;
          void handleFinished().finally(() => { overlapNextRef.current = false; });
        };

        // Everything below reads refs, so it can run the moment playback ends (or just before)
        const handleFinished = async () => {
          // Abort if a new play/stop happened
          if (myToken !== playTokenRef.current) return;
          if (pageTail) {
            const next = getTailVerseAfter(pageTail, verse);
            if (next) await playVerse(next, { pageTail });
            else goOnAfterPage(pageTail.page, verse.number === getSurahVerseCount(verse.surahNumber));
            return;
          }
          // A repeat session overrides autoplay and the play mode
          const repeat = repeatRef.current;
          if (repeat) {
            const stopRepeat = () => {
              endRepeat();
              setAudioState(prev => ({ ...prev, isPlaying: false, currentVerse: null }));
            };
            // Playback left the session's surah
            if (verse.surahNumber !== repeat.surah) return stopRepeat();
            const next = getNextRepeatPosition(repeat.plan, repeat.position);
            const target = !next ? undefined : next.verse === verse.number
              ? verse
              : allVersesRef.current.find(v => v.surahNumber === repeat.surah && v.number === next.verse);
            if (!next || !target) return stopRepeat();

            const proceed = () => {
              clearGap();
              if (myToken !== playTokenRef.current || repeatRef.current !== repeat) return;
              repeatRef.current = { ...repeat, position: next };
              publishRepeat();
              if (target.id === verse.id) void replayVerse(verse);
              else void playVerse(target);
            };
            if (repeat.plan.gapMs <= 0) {
              proceed();
              return;
            }
            // Silent pause: shown as still playing; pause() holds it, resume() skips the rest of it
            gapRef.current = { proceed, timer: setTimeout(proceed, repeat.plan.gapMs) };
            publishRepeat(true);
            setAudioState(prev => ({ ...prev, isPlaying: true }));
            return;
          }

          const mode = settingsRef.current.audioPlayMode;

          // Loop current verse immediately
          if (mode === 'loopVerse') {
            await replayVerse(verse);
            return;
          }

          // Determine if this was the last verse of current surah buffer
          const versesArr = allVersesRef.current;
          const idx = versesArr.findIndex(v => v.id === verse.id);
          if (idx === -1 || endsHere()) {
            setAudioState(prev => ({ ...prev, isPlaying: false, currentVerse: null }));
            return;
          }
          const isLastVerse = idx === versesArr.length - 1;

          if (!isLastVerse) {
            // Not last verse: follow autoplay toggle for next-verse behavior
            if (settingsRef.current.autoplayEnabled) {
              playNextVerse(verse);
            } else {
              setAudioState(prev => ({ ...prev, isPlaying: false, currentVerse: null }));
            }
            return;
          }

          // End-of-surah behavior: ignore autoplay flag and follow play mode
          if (mode === 'loopSurah') {
            const first = versesArr[0];
            if (first) await playVerse(first);
            else setAudioState(prev => ({ ...prev, isPlaying: false, currentVerse: null }));
            return;
          }

          if (mode === 'nextSurah') {
            try {
              const nextSurah = verse.surahNumber + 1;
              if (nextSurah <= 114) {
                pausedRef.current = false;
                setAudioState(prev => ({ ...prev, isPlaying: true, isLoading: true }));
                const loaded = await loadSurah(nextSurah);
                if (myToken !== playTokenRef.current) return;
                if (loaded && loaded.verses.length > 0) {
                  // CRITICAL: Update allVerses BEFORE playing to avoid index -1 lookup
                  setAllVerses(loaded.verses);
                  allVersesRef.current = loaded.verses;
                  logger.debug('Updated allVerses to next surah in finish handler, length:', loaded.verses.length);
                  await playVerse(loaded.verses[0], { keepPause: true });
                } else {
                  setAudioState(prev => ({ ...prev, isPlaying: false, isLoading: false, currentVerse: null }));
                }
              } else {
                setAudioState(prev => ({ ...prev, isPlaying: false, currentVerse: null }));
              }
            } catch (e) {
              console.error('Error loading next surah on finish:', e);
              setAudioState(prev => ({ ...prev, isPlaying: false, isLoading: false, currentVerse: null }));
            }
            return;
          }

          // stopAtEnd or unknown mode
          setAudioState(prev => ({ ...prev, isPlaying: false, currentVerse: null }));
        };

        // Android reports the end more than once (state change and playing change); handle it once
        let finishHandled = false;
        // A replay re-arms only once the sound reports playing again, so a duplicate end event
        // that arrives right after the first one is still ignored
        let rearmPending = false;
        rearmRef.current = () => {
          rearmPending = true;
        };
        const player = newSound;
        const statusSubscription = onStatus(player, (status: PlayerStatus) => {
          if (myToken !== playTokenRef.current) return;
          if (status.error) {
            // The player stopped with an error mid-verse (e.g. the connection dropped): stop and say so
            // instead of staying "playing" with no sound
            logger.warn(`Audio playback error: ${audioUri}`, status.error);
            clearEarlyTimer();
            playTokenRef.current++;
            detachRef.current?.();
            detachRef.current = null;
            player.clearLockScreenControls();
            releasePlayer(player);
            failPlayback(verse);
            return;
          }
          if (status.playing && !status.didJustFinish) pausedRef.current = false;
          // Play pressed on the lock screen during a pause between repeats: go on right away
          const gap = gapRef.current;
          if (gap && status.playing && !status.didJustFinish) {
            player.pause();
            gap.proceed();
            return;
          }
          // Repeated end events would undo the loading state of what comes next
          if (status.didJustFinish && finishHandled) return;
          const positionMillis = (status.currentTime || 0) * 1000;
          durationMillis = (status.duration || 0) * 1000;
          positionListenersRef.current.forEach(listener => listener(verse.id, positionMillis));
          // Position ticks alone don't touch audioState (nothing reads it; see subscribeToPosition)
          setAudioState(prev => {
            // A running pause between repeats counts as playing (the finished sound itself reports paused)
            const isPlaying = gapRef.current?.timer ? true : status.playing || false;
            if (prev.isPlaying === isPlaying && prev.duration === durationMillis && !prev.isLoading) return prev;
            return { ...prev, isPlaying, duration: durationMillis, position: positionMillis, isLoading: false };
          });

          clearEarlyTimer();
          if (rearmPending && status.playing && !status.didJustFinish) {
            rearmPending = false;
            finishHandled = false;
            startedEarly = false;
            logged = false;
          }
          if (status.didJustFinish) {
            finishHandled = true;
            logOnce();
            if (!startedEarly) void handleFinished();
            return;
          }
          buffering = !!status.isBuffering;
          if (status.playing && durationMillis && !buffering) {
            const remainingMs = (durationMillis - positionMillis) / (status.playbackRate || 1);
            const wait = remainingMs - OVERLAP_LEAD_MS;
            if (wait <= EARLY_START_WINDOW_MS) earlyTimer = setTimeout(startNextEarly, Math.max(0, wait));
          }
        });
        const commandSubscription = onLockScreenCommand(player, command => lockCommandRef.current(command));
        detachRef.current = () => {
          clearEarlyTimer();
          statusSubscription.remove();
          commandSubscription.remove();
        };

        setAudioState(prev => ({
          ...prev,
          currentVerse: verse,
          isPlaying: !pausedRef.current,
          isLoading: false,
        }));

        logger.debug(`Successfully loaded and playing verse: ${verse.id}`);

        // Start downloading whatever plays next while this verse plays
        if (!endsHere()) preloadUpcoming(verse);
      } finally {
        releasePrevious();
      }

    } catch (error) {
      console.error('Error playing audio:', error);
      failPlayback(verse);
    }
  };

  // Media notification / lock screen buttons. "Next" goes to the following verse (the next surah after
  // the last one); "previous" restarts the verse, or goes to the one before when it has just started.
  // In a repeat session they stay within the range.
  lockCommandRef.current = (command: LockScreenCommand) => {
    const verse = currentVerseRef.current;
    const current = soundRef.current;
    if (!verse) return;
    // Reading whole pages: previous restarts the page (or goes to the one before when it has just started), next turns it
    const page = pageRef.current;
    if (page !== null) {
      const pageStartSeconds = pageStartMsRef.current / 1000;
      if (command === 'next') {
        if (page < TOTAL_MUSHAF_PAGES) void playPage(page + 1);
      } else if ((current?.currentTime ?? 0) - pageStartSeconds > RESTART_THRESHOLD_SECONDS || page <= 1) {
        current?.seekTo(pageStartSeconds).then(() => current.play()).catch(() => { });
      } else {
        void playPage(page - 1);
      }
      return;
    }
    const versesArr = allVersesRef.current;
    const inSurah = (num: number) => versesArr.find(v => v.surahNumber === verse.surahNumber && v.number === num);
    const repeat = repeatRef.current;
    const restart = () => {
      clearGap();
      if (repeat) publishRepeat();
      rearmRef.current?.();
      current?.seekTo(0).then(() => current.play()).catch(() => { });
    };

    const pageTail = pageTailRef.current;
    if (pageTail) {
      const index = pageTail.verses.findIndex(v => v.id === verse.id);
      const target = pageTail.verses[command === 'next' ? index + 1 : index - 1];
      if (command === 'previous' && ((current?.currentTime ?? 0) > RESTART_THRESHOLD_SECONDS || (!target && pageTail.page <= 1))) restart();
      else if (target) void playVerse(target, { pageTail });
      else if (command === 'previous') void playPage(pageTail.page - 1, lastVerseOfPage(pageTail.page - 1));
      else if (pageTail.page < TOTAL_MUSHAF_PAGES) void playPage(pageTail.page + 1);
      return;
    }

    if (command === 'previous') {
      const playedSeconds = current?.currentTime ?? 0;
      const back = repeat ? getSkipBackPosition(repeat.plan, repeat.position) : null;
      const before = repeat ? (back ? inSurah(back.verse) : undefined) : inSurah(verse.number - 1);
      if (playedSeconds > RESTART_THRESHOLD_SECONDS || !before) {
        restart();
        return;
      }
      if (repeat && back) {
        repeatRef.current = { ...repeat, position: back };
        publishRepeat();
      }
      void playVerse(before);
      return;
    }

    if (repeat) {
      const forward = getSkipForwardPosition(repeat.plan, repeat.position);
      const next = inSurah(forward.verse);
      if (!next) return;
      repeatRef.current = { ...repeat, position: forward };
      if (next.id === verse.id) restart();
      else {
        publishRepeat();
        void playVerse(next);
      }
      return;
    }
    const next = inSurah(verse.number + 1);
    if (next) {
      void playVerse(next);
      return;
    }
    if (verse.surahNumber >= 114) return;
    const myToken = playTokenRef.current;
    pausedRef.current = false;
    pendingSurahRef.current = verse.surahNumber + 1;
    loadSurah(verse.surahNumber + 1)
      .then(loaded => {
        pendingSurahRef.current = null;
        if (!loaded?.verses.length || myToken !== playTokenRef.current) return;
        setAllVerses(loaded.verses);
        allVersesRef.current = loaded.verses;
        void playVerse(loaded.verses[0], { keepPause: true });
      })
      .catch(() => { pendingSurahRef.current = null; });
  };

  // Recitation over (end of the surah or range): take it off the notification and lock screen
  useEffect(() => {
    if (!audioState.currentVerse) {
      try { soundRef.current?.clearLockScreenControls(); } catch { }
    }
  }, [audioState.currentVerse]);

  // Stops on a verse whose audio couldn't play and flags it; the audio bar shows the error and its
  // play button tries again. Nothing advances, so autoplay can't skip through verses in silence.
  const failPlayback = (verse: VerseType) => {
    soundRef.current = null;
    currentVerseRef.current = null;
    setSound(null);
    setAudioState(prev => ({
      ...prev,
      currentVerse: verse,
      isPlaying: false,
      isLoading: false,
      loadError: true,
      duration: 0,
      position: 0,
    }));
  };

  const pause = async () => {
    try {
      // Hold a pause between repeats; resume() goes on from there
      if (gapRef.current?.timer) {
        clearTimeout(gapRef.current.timer);
        gapRef.current.timer = null;
      }
      pausedRef.current = true;
      soundRef.current?.pause();
      setAudioState(prev => ({ ...prev, isPlaying: false }));
    } catch (error) {
      console.error('Error pausing audio:', error);
    }
  };

  const resume = async () => {
    try {
      pausedRef.current = false;
      if (gapRef.current) {
        gapRef.current.proceed();
        return;
      }
      soundRef.current?.play();
      setAudioState(prev => ({ ...prev, isPlaying: true }));
    } catch (error) {
      console.error('Error resuming audio:', error);
    }
  };

  const stop = async () => {
    try {
      // Invalidate current session to cancel pending timers/callbacks
      playTokenRef.current++;
      pausedRef.current = false;
      endRepeat();
      const current = soundRef.current;
      if (current) {
        soundRef.current = null;
        // Detach status updates first to avoid stray updates
        detachRef.current?.();
        detachRef.current = null;
        rearmRef.current = null;
        try { current.clearLockScreenControls(); } catch { }
        releasePlayer(current);
        setSound(null);
      }
      currentVerseRef.current = null;
      pendingSurahRef.current = null;
      pageRef.current = null;
      pageStartMsRef.current = 0;
      setAudioState({
        isPlaying: false,
        currentVerse: null,
        duration: 0,
        position: 0,
        isLoading: false,
        loadError: false,
        page: null,
      });
    } catch (error) {
      console.error('Error stopping audio:', error);
    }
  };

  // A verse the user chose to play: inside the repeat range the session goes on from there, otherwise it ends
  const playVerseFromUser = async (verse: VerseType, options?: { single?: boolean }) => {
    const repeat = repeatRef.current;
    if (repeat) {
      const jump = verse.surahNumber === repeat.surah ? getJumpPosition(repeat.plan, repeat.position, verse.number) : null;
      if (jump) {
        repeatRef.current = { ...repeat, position: jump };
        publishRepeat();
      } else {
        endRepeat();
      }
    }
    await playVerse(verse, options);
  };

  // Verse play button: stops the verse if it's the one playing, otherwise plays it
  const toggleVerse = async (verse: VerseType) => {
    const isThisVersePlaying = audioState.isPlaying &&
      audioState.currentVerse?.surahNumber === verse.surahNumber &&
      audioState.currentVerse?.number === verse.number;
    if (isThisVersePlaying) {
      await stop();
    } else {
      await playVerseFromUser(verse, { single: true });
    }
  };

  /**
   * Whether reading on from a verse uses the continuous recording (page files, or a surah file with timings) instead
   * of verse files: the reciter has one, continuous reading is chosen, and the play mode goes on past the verse
   * (not a single verse, not the verse on loop)
   */
  const readsContinuously = () => {
    const current = settingsRef.current;
    const reciter = availableRecitersRef.current.find(r => r.id === current.selectedReciter);
    return hasContinuousPageAudio(reciter) && current.pageAudioMode !== 'verse'
      && current.autoplayEnabled && current.audioPlayMode !== 'loopVerse';
  };

  /**
   * Reads on from a verse: with continuous reading, from the verse's place in its page (or surah) recording, the
   * pages after it following settings.pagePlayMode; otherwise verse by verse. Inside a running repeat range the
   * repeat session goes on from the verse instead.
   */
  const playFromVerse = async (verse: VerseType) => {
    const repeat = repeatRef.current;
    const inRepeat = !!repeat && verse.surahNumber === repeat.surah && !!getJumpPosition(repeat.plan, repeat.position, verse.number);
    if (inRepeat || !readsContinuously()) {
      await playVerseFromUser(verse);
      return;
    }
    const page = getPageForVerse(verse.surahNumber, verse.number);
    if (page) await playPage(page, verse);
    else await playVerseFromUser(verse);
  };

  // toggleVerse for reading on from the verse (playFromVerse)
  const toggleFromVerse = async (verse: VerseType) => {
    const isThisVersePlaying = audioState.isPlaying &&
      audioState.currentVerse?.surahNumber === verse.surahNumber &&
      audioState.currentVerse?.number === verse.number;
    if (isThisVersePlaying) {
      await stop();
    } else {
      await playFromVerse(verse);
    }
  };

  const togglePlayPause = async () => {
    if (audioState.isPlaying) {
      await pause();
    } else if (audioState.page && !soundRef.current && !audioState.isLoading) {
      // The page file failed: try it again, from the verse it stopped on when that is known
      await playPage(audioState.page.number, audioState.page.verseKnown ? audioState.currentVerse ?? undefined : undefined);
    } else if (audioState.currentVerse && !soundRef.current && !audioState.isLoading) {
      // Nothing loaded for this verse (its audio failed): try it again (a repeat session the same way)
      if (repeatRef.current) await playVerse(audioState.currentVerse);
      else await playFromVerse(audioState.currentVerse);
    } else if (audioState.currentVerse || audioState.isLoading) {
      await resume();
    }
  };

  const changePlaybackRate = async (rate: number) => {
    if (soundRef.current) {
      try {
        soundRef.current.setPlaybackRate(rate);
        logger.debug(`Playback rate changed to: ${rate}x`);
      } catch (error) {
        console.error('Error changing playback rate:', error);
      }
    }
  };

  /**
   * Starts a repeat session over start..end of one surah: each verse `perVerse` times, the whole range
   * `rangeCycles` rounds (0 = until stopped), with `gapMs` of silence between plays.
   */
  const startRepeat = async (surahNumber: number, options: RepeatPlan) => {
    try {
      pausedRef.current = false;
      // Ensure we have the correct surah verses loaded
      if (!allVersesRef.current.length || allVersesRef.current[0].surahNumber !== surahNumber) {
        pendingSurahRef.current = surahNumber;
        const loaded = await loadSurah(surahNumber);
        pendingSurahRef.current = null;
        if (!loaded || !loaded.verses.length) {
          console.warn('Unable to load surah for verse repeat');
          return;
        }
        setAllVerses(loaded.verses);
        allVersesRef.current = loaded.verses;
      }

      const versesArr = allVersesRef.current;
      const verseCount = versesArr.reduce((max, v) => v.surahNumber === surahNumber ? Math.max(max, v.number) : max, 0);
      const plan = normalizeRepeatPlan(options, verseCount);
      const startVerse = versesArr.find(v => v.surahNumber === surahNumber && v.number === plan.start);
      if (!startVerse) {
        console.warn('Start verse not found for verse repeat');
        return;
      }

      clearGap();
      repeatRef.current = { surah: surahNumber, plan, position: getFirstRepeatPosition(plan) };
      publishRepeat();
      await playVerse(startVerse, { keepPause: true });
    } catch (error) {
      console.error('Error starting verse repeat:', error);
    }
  };

  // New verses or counts for the running session: the verse being read goes on when it is still among them. A pause
  // between plays belongs to the old plan, so there the new one starts over.
  const changeRepeat = (options: RepeatPlan) => {
    const repeat = repeatRef.current;
    if (!repeat) return;
    const plan = normalizeRepeatPlan(options, options.end);
    const position = gapRef.current ? null : getPositionInChangedPlan(plan, repeat.position);
    if (!position) {
      void startRepeat(repeat.surah, plan);
      return;
    }
    repeatRef.current = { surah: repeat.surah, plan, position };
    publishRepeat();
  };

  // Ends the repeat session; playback goes on with the normal play mode. Stops instead when it
  // ends during a pause between plays, as nothing would play next.
  const cancelRepeat = () => {
    const waiting = !!gapRef.current;
    endRepeat();
    if (waiting) void stop();
  };

  /**
   * Reads a mushaf page from the selected reciter's whole-page file (EveryAyah PageMp3s), one continuous recording
   * without the small gaps between verse files. What follows the page is up to settings.pagePlayMode: the next
   * page, the same page again, or nothing (at the page's end, or at the end of the surah: the end of the page its
   * last verse is on, or that verse's own end where the page's verse offsets are known). The verse being read is
   * worked out from the page's verse offsets (services/pageAudio) where they are known; otherwise currentVerse
   * stays on the page's first verse. `fromVerse` starts the reading at that verse of the page (its offset in the page
   * file); where the page's offsets are unknown the page is read from its start.
   */
  // Stops the current sound right away; the returned function releases it, once the next sound has taken over the
  // media notification (so the notification and its foreground service stay up in between)
  const takeOverPrevious = () => {
    const previous = soundRef.current;
    detachRef.current?.();
    detachRef.current = null;
    rearmRef.current = null;
    previous?.pause();
    soundRef.current = null;
    let previousReleased = !previous;
    return () => {
      if (previousReleased) return;
      previousReleased = true;
      releasePlayer(previous);
    };
  };

  // A player for a page or surah file (preloaded if it was), retried once; null when it failed or was superseded
  const loadLongFile = async (uri: string, myToken: number): Promise<{ player: AudioPlayer | null; failed: boolean }> => {
    const rate = settingsRef.current.playbackRate;
    let player = await takePreloadedUri(uri);
    if (myToken !== playTokenRef.current) {
      releasePlayer(player);
      return { player: null, failed: false };
    }
    if (player) {
      try {
        player.setPlaybackRate(rate);
      } catch {
        releasePlayer(player);
        player = null;
      }
    }
    for (let attempt = 0; !player; attempt++) {
      try {
        player = await createSoundWithTimeout(uri, rate);
      } catch (error) {
        if (myToken !== playTokenRef.current) return { player: null, failed: false };
        if (attempt >= LOAD_RETRIES) {
          logger.warn(`Audio could not be loaded: ${uri}`, error);
          return { player: null, failed: true };
        }
        await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS));
        if (myToken !== playTokenRef.current) return { player: null, failed: false };
      }
    }
    if (myToken !== playTokenRef.current) {
      releasePlayer(player);
      return { player: null, failed: false };
    }
    return { player, failed: false };
  };

  const playPage = async (pageNumber: number, fromVerse?: VerseRef) => {
    const reciter = availableRecitersRef.current.find(r => r.id === settingsRef.current.selectedReciter);
    if (!reciter?.pageAudioFolder && reciter?.surahAudio) {
      const [surahNumber, firstVerseNumber] = fromVerse
        ? [fromVerse.surahNumber, fromVerse.number]
        : getVerseRangesForPage(pageNumber)[0] ?? [];
      if (surahNumber) await playSurahAudio(surahNumber, firstVerseNumber);
      return;
    }
    const myToken = ++playTokenRef.current;
    endRepeat();
    pageRef.current = pageNumber;
    pageTailRef.current = null;
    pageStartMsRef.current = 0;
    pausedRef.current = false;
    setAudioState(prev => ({ ...prev, isPlaying: true, isLoading: true, loadError: false, page: { number: pageNumber, verseKnown: false } }));
    const releasePrevious = takeOverPrevious();

    try {
      const folder = reciter?.pageAudioFolder;
      const verses = await loadPageVerses(pageNumber);
      if (myToken !== playTokenRef.current) {
        releasePrevious();
        return;
      }
      if (!folder || !verses.length) {
        // The reciter was changed to one without page files: nothing to read
        releasePrevious();
        void stop();
        return;
      }
      const firstVerse = verses[0];
      // The verse the reading starts from: the one asked for, else the page's first
      const fromIndex = fromVerse
        ? Math.max(0, verses.findIndex(v => v.surahNumber === fromVerse.surahNumber && v.number === fromVerse.number))
        : 0;
      const uri = getPageAudioUrl(pageNumber, folder);
      const sharesPending = getPageVerseShares(folder, pageNumber, verses.length);

      const { player, failed } = await loadLongFile(uri, myToken);
      if (!player) {
        releasePrevious();
        if (failed) {
          // Offline, but the verses to read are downloaded: read them verse by verse from those files instead
          const { surahNumber, number } = verses[fromIndex];
          if (reciter) await loadOfflineAudio();
          if (myToken !== playTokenRef.current) return;
          if (reciter && hasPageSurahDownloaded(reciter.id, pageNumber, surahNumber, number)) {
            const surah = await loadSurah(surahNumber);
            if (myToken !== playTokenRef.current) return;
            if (surah) {
              setAllVerses(surah.verses);
              allVersesRef.current = surah.verses;
            }
            void playVerse(verses[fromIndex], { keepPause: true });
            return;
          }
          failPlayback(verses[fromIndex]);
        }
        return;
      }

      // Verse offsets arrive with (or soon after) the file; they become times once the duration is known
      let shares: number[] | null = null;
      let starts: number[] | null = null;
      // Starting mid-page needs the offsets first: seek to the verse's start, or read the page from its start
      // where they are unknown
      let startIndex = 0;
      let pendingSeek: { targetMs: number; since: number } | null = null;
      // Where the last seek aimed
      let seekTargetMs = 0;
      if (fromIndex > 0) {
        shares = await sharesPending.catch(() => null);
        if (myToken !== playTokenRef.current) {
          releasePlayer(player);
          releasePrevious();
          return;
        }
        if (shares && player.duration > 0) {
          starts = getPageVerseStarts(shares, player.duration * 1000);
          startIndex = fromIndex;
          seekTargetMs = starts[fromIndex];
          pendingSeek = { targetMs: seekTargetMs, since: Date.now() };
          await player.seekTo(starts[fromIndex] / 1000).catch(() => { });
          if (myToken !== playTokenRef.current) {
            releasePlayer(player);
            releasePrevious();
            return;
          }
        }
      } else {
        sharesPending.then(result => { shares = result; }).catch(() => { });
      }
      const startVerse = verses[startIndex];
      // The surah being read: one that ended on this page before the reading started doesn't count
      const surahEndsOnPage = pageEndsSurah(pageNumber, verses[fromIndex]);
      const meter = createListenMeter(logListen);
      if (!pausedRef.current) player.play();

      soundRef.current = player;
      currentVerseRef.current = startVerse;
      setSound(player);
      showOnLockScreen(player, t('audioBar.page', { number: pageNumber }), reciter?.name);
      releasePrevious();

      const handleFinished = () => {
        if (myToken !== playTokenRef.current) return;
        goOnAfterPage(pageNumber, surahEndsOnPage);
      };
      // Index of the verse read at the last status update, to notice a surah ending mid-page
      let lastIndex = startIndex;

      stepVerseInFileRef.current = command => {
        if (myToken !== playTokenRef.current || !starts) return false;
        // Presses in quick succession count from where the last one is heading
        const positionMs = pendingSeek?.targetMs ?? steadyPosition(seekTargetMs, player.currentTime * 1000, SEEK_SHORT_MS);
        const index = getVerseStepIndex(starts, positionMs, command, RESTART_THRESHOLD_SECONDS * 1000);
        if (index >= verses.length) {
          if (pageNumber < TOTAL_MUSHAF_PAGES) void playPage(pageNumber + 1);
          return true;
        }
        if (index < 0 && pageNumber > 1) {
          void playPage(pageNumber - 1, lastVerseOfPage(pageNumber - 1));
          return true;
        }
        // Set by hand, so that skipping into the next surah isn't taken for this one having ended
        lastIndex = Math.max(0, index);
        const targetMs = starts[lastIndex];
        seekTargetMs = targetMs;
        pendingSeek = { targetMs, since: Date.now() };
        pausedRef.current = false;
        void player.seekTo(targetMs / 1000).catch(() => { }).then(() => {
          if (myToken === playTokenRef.current && !pausedRef.current) player.play();
        });
        return true;
      };

      let finishHandled = false;
      const statusSubscription = onStatus(player, (status: PlayerStatus) => {
        if (myToken !== playTokenRef.current) return;
        if (status.error) {
          // Some page recordings join mono and stereo verses, and browsers stop where the channels change. The
          // verses' own files still play: they read the rest of the page, and page recordings go on after it.
          logger.warn(`Page audio playback error: ${uri}`, status.error);
          const resumeIndex = !starts ? 0
            : pendingSeek ? getPageVerseIndex(starts, pendingSeek.targetMs)
              : getVerseIndexAfterBreak(starts, player.currentTime * 1000);
          // playVerse replaces this sound, which has no more to say
          detachRef.current?.();
          detachRef.current = null;
          void playVerse(verses[resumeIndex], { keepPause: true, pageTail: { page: pageNumber, verses } });
          return;
        }
        const reportedMillis = (status.currentTime || 0) * 1000;
        const seek = pendingSeek;
        if (seek) {
          const landed = reportedMillis >= seek.targetMs - SEEK_SHORT_MS && reportedMillis <= seek.targetMs + SEEK_SETTLE_MS;
          if (!landed && Date.now() - seek.since < SEEK_GIVE_UP_MS) return;
          pendingSeek = null;
        }
        const positionMillis = steadyPosition(seekTargetMs, reportedMillis, SEEK_SHORT_MS);
        const pageDurationMillis = (status.duration || 0) * 1000;
        if (shares && !starts && pageDurationMillis > 0) starts = getPageVerseStarts(shares, pageDurationMillis);

        // The verse being read, with its position and length within the page (word highlighting follows them)
        const index = starts ? getPageVerseIndex(starts, positionMillis) : 0;
        const verse = verses[index];
        const verseStart = starts ? starts[index] : 0;
        const verseEnd = starts ? (starts[index + 1] ?? pageDurationMillis) : pageDurationMillis;
        const verseKnown = !!starts;
        if (status.playing) pausedRef.current = false;
        meter.tick(verse.surahNumber, positionMillis, !!status.playing);
        // Stop at the end of the surah: one that ends mid-page ends when the next surah's first verse begins
        const previousVerse = verses[lastIndex];
        lastIndex = index;
        if (index > 0 && previousVerse !== verse && settingsRef.current.pagePlayMode === 'stopAtSurah'
          && previousVerse.surahNumber !== verse.surahNumber && previousVerse.number === getSurahVerseCount(previousVerse.surahNumber)) {
          void stop();
          return;
        }
        currentVerseRef.current = verse;
        if (verseKnown) positionListenersRef.current.forEach(listener => listener(verse.id, positionMillis - verseStart));

        setAudioState(prev => {
          const isPlaying = status.playing || false;
          const duration = verseEnd - verseStart;
          if (prev.isPlaying === isPlaying && prev.currentVerse === verse && prev.duration === duration
            && prev.page?.verseKnown === verseKnown && !prev.isLoading) return prev;
          return {
            ...prev, isPlaying, currentVerse: verse, duration, position: positionMillis - verseStart, isLoading: false,
            page: { number: pageNumber, verseKnown },
          };
        });

        if (status.didJustFinish && !finishHandled) {
          finishHandled = true;
          handleFinished();
        }
      });
      const commandSubscription = onLockScreenCommand(player, command => lockCommandRef.current(command));
      detachRef.current = () => {
        meter.flush();
        statusSubscription.remove();
        commandSubscription.remove();
      };

      setAudioState(prev => {
        if (fromVerse) {
          return { ...prev, currentVerse: startVerse, isPlaying: !pausedRef.current, isLoading: false, page: { number: pageNumber, verseKnown: !!starts } };
        }
        return {
          ...prev,
          currentVerse: prev.page?.number === pageNumber && prev.currentVerse && verses.includes(prev.currentVerse) ? prev.currentVerse : firstVerse,
          isPlaying: !pausedRef.current,
          isLoading: false,
          page: prev.page?.number === pageNumber ? prev.page : { number: pageNumber, verseKnown: false },
        };
      });

      // Download the page that follows while this one plays
      const mode = settingsRef.current.pagePlayMode;
      const pageFollows = mode === 'continue' || (mode === 'stopAtSurah' && !surahEndsOnPage);
      if (pageFollows && pageNumber < TOTAL_MUSHAF_PAGES) {
        preloadUri(getPageAudioUrl(pageNumber + 1, folder));
      }
    } catch (error) {
      console.error('Error playing page audio:', error);
      releasePrevious();
      if (myToken === playTokenRef.current) void stop();
    }
  };

  /**
   * Reads pages from the selected reciter's full-surah recording (reciters without page files, see
   * Reciter.surahAudio): plays the surah file from `fromVerse` on, follows the verse being read with the surah's
   * verse timings (services/surahAudio) and turns the page as the recitation moves on to the next one. When the
   * surah ends the next surah's file follows; settings.pagePlayMode decides where reading stops or starts over, as
   * with page files. A surah without timings is read verse by verse instead.
   */
  const playSurahAudio = async (surahNumber: number, fromVerse: number) => {
    const myToken = ++playTokenRef.current;
    endRepeat();
    const startPage = getPageForVerse(surahNumber, fromVerse) ?? 1;
    pageRef.current = startPage;
    pageTailRef.current = null;
    pausedRef.current = false;
    setAudioState(prev => ({ ...prev, isPlaying: true, isLoading: true, loadError: false, page: { number: startPage, verseKnown: false } }));
    const releasePrevious = takeOverPrevious();

    try {
      const reciter = availableRecitersRef.current.find(r => r.id === settingsRef.current.selectedReciter);
      const surahAudio = reciter?.surahAudio;
      const surah = await loadSurah(surahNumber);
      const timings = surahAudio && surah?.verses.length
        ? await getSurahVerseTimings(surahAudio.timingsFile, surahNumber, surah.verses.length)
        : null;
      if (myToken !== playTokenRef.current) {
        releasePrevious();
        return;
      }
      const verses = surah?.verses ?? [];
      const firstVerse = verses.find(v => v.number === fromVerse) ?? verses[0];
      if (!surahAudio || !firstVerse) {
        // The reciter was changed to one without surah files: nothing to read
        releasePrevious();
        void stop();
        return;
      }
      if (!timings) {
        // No timings for this surah's file: read it verse by verse, through the end of the surah
        releasePrevious();
        pageRef.current = null;
        setAllVerses(verses);
        allVersesRef.current = verses;
        await playVerse(firstVerse, { keepPause: true });
        return;
      }

      const uri = getSurahAudioUrl(surahNumber, surahAudio.baseUrl);
      const { player, failed } = await loadLongFile(uri, myToken);
      if (!player) {
        releasePrevious();
        if (!failed) return;
        // Offline, but the verse is downloaded: read the surah verse by verse from those files instead
        if (reciter) await loadOfflineAudio();
        if (myToken !== playTokenRef.current) return;
        if (reciter && getDownloadedFiles(reciter.id).has(verseFileId(surahNumber, firstVerse.number))) {
          pageRef.current = null;
          setAllVerses(verses);
          allVersesRef.current = verses;
          await playVerse(firstVerse, { keepPause: true });
          return;
        }
        failPlayback(firstVerse);
        return;
      }

      let page = startPage;
      // A seek is under way: statuses from before it lands report the old position and are ignored
      let pendingSeek: { targetMs: number; since: number } | null = null;
      let seekTargetMs = 0;
      const seekTo = (targetMs: number) => {
        seekTargetMs = targetMs;
        pendingSeek = { targetMs, since: Date.now() };
        return player.seekTo(targetMs / 1000).catch(() => { });
      };
      let shownOnLockScreen = false;
      const showPage = (pageNumber: number) => {
        page = pageNumber;
        pageRef.current = pageNumber;
        const [pageSurah, pageFirstVerse] = getVerseRangesForPage(pageNumber)[0] ?? [];
        // A page that started in the previous surah restarts from this surah's start
        pageStartMsRef.current = pageSurah === surahNumber ? timings.starts[pageFirstVerse - 1] ?? 0 : 0;
        const title = t('audioBar.page', { number: pageNumber });
        if (shownOnLockScreen) updateLockScreenTitle(player, title, reciter?.name);
        else showOnLockScreen(player, title, reciter?.name);
        shownOnLockScreen = true;
      };

      const startMs = timings.starts[firstVerse.number - 1] ?? 0;
      if (startMs > 0) await seekTo(startMs);
      if (myToken !== playTokenRef.current) {
        releasePlayer(player);
        releasePrevious();
        return;
      }
      if (!pausedRef.current) player.play();
      const meter = createListenMeter(logListen);
      soundRef.current = player;
      currentVerseRef.current = firstVerse;
      setSound(player);
      showPage(startPage);
      releasePrevious();

      // Reading the same page again: seek back to its start, or reopen it when it starts in the previous surah
      const restartPage = (pageNumber: number) => {
        const [pageSurah, pageFirstVerse] = getVerseRangesForPage(pageNumber)[0] ?? [];
        if (pageSurah !== surahNumber) {
          if (pageSurah) void playSurahAudio(pageSurah, pageFirstVerse);
          return;
        }
        surahEndHandled = false;
        void seekTo(timings.starts[pageFirstVerse - 1] ?? 0).then(() => {
          if (myToken === playTokenRef.current && !pausedRef.current) player.play();
        });
      };

      // The recitation of the surah is over: the next surah follows, unless the play mode stops or repeats here
      let surahEndHandled = false;
      const handleSurahEnd = () => {
        if (surahEndHandled) return;
        surahEndHandled = true;
        const mode = settingsRef.current.pagePlayMode;
        const nextSurahPage = surahNumber < 114 ? getPageForVerse(surahNumber + 1, 1) : null;
        // The next surah starts on the page being read: reading this page goes on into it
        const continuesOnPage = nextSurahPage === page;
        if (mode === 'continue' && nextSurahPage) void playSurahAudio(surahNumber + 1, 1);
        else if ((mode === 'stopAtPage' || mode === 'loopPage') && continuesOnPage) void playSurahAudio(surahNumber + 1, 1);
        else if (mode === 'loopPage') restartPage(page);
        else void stop();
      };

      stepVerseInFileRef.current = command => {
        if (myToken !== playTokenRef.current) return false;
        const positionMs = pendingSeek?.targetMs ?? steadyPosition(seekTargetMs, player.currentTime * 1000, SEEK_SHORT_MS);
        const index = getVerseStepIndex(timings.starts, positionMs, command, RESTART_THRESHOLD_SECONDS * 1000);
        if (index >= verses.length) {
          if (surahNumber < 114) void playSurahAudio(surahNumber + 1, 1);
          return true;
        }
        if (index < 0 && surahNumber > 1) {
          void playSurahAudio(surahNumber - 1, getSurahVerseCount(surahNumber - 1));
          return true;
        }
        const target = Math.max(0, index);
        // Turned here, so that the play mode doesn't stop or repeat at a page left by hand
        const targetPage = getPageForVerse(surahNumber, verses[target].number) ?? page;
        if (targetPage !== page) showPage(targetPage);
        surahEndHandled = false;
        pausedRef.current = false;
        void seekTo(timings.starts[target]).then(() => {
          if (myToken === playTokenRef.current && !pausedRef.current) player.play();
        });
        return true;
      };

      const statusSubscription = onStatus(player, (status: PlayerStatus) => {
        if (myToken !== playTokenRef.current) return;
        if (status.error) {
          logger.warn(`Surah audio playback error: ${uri}`, status.error);
          playTokenRef.current++;
          detachRef.current?.();
          detachRef.current = null;
          player.clearLockScreenControls();
          releasePlayer(player);
          failPlayback(currentVerseRef.current ?? firstVerse);
          return;
        }
        const reportedMillis = (status.currentTime || 0) * 1000;
        const seek = pendingSeek;
        if (seek) {
          const landed = reportedMillis >= seek.targetMs - SEEK_SHORT_MS && reportedMillis <= seek.targetMs + SEEK_SETTLE_MS;
          if (!landed && Date.now() - seek.since < SEEK_GIVE_UP_MS) return;
          pendingSeek = null;
        }
        const positionMillis = steadyPosition(seekTargetMs, reportedMillis, SEEK_SHORT_MS);

        if (status.playing) pausedRef.current = false;
        meter.tick(surahNumber, positionMillis, !!status.playing);
        const index = getPageVerseIndex(timings.starts, positionMillis);
        const verse = verses[index];
        const versePage = getPageForVerse(surahNumber, verse.number) ?? page;
        if (versePage !== page) {
          // The recitation moved on to the next page
          const mode = settingsRef.current.pagePlayMode;
          if (mode === 'stopAtPage') {
            void stop();
            return;
          }
          if (mode === 'loopPage') {
            restartPage(page);
            return;
          }
          showPage(versePage);
        }
        if (!surahEndHandled && (status.didJustFinish || positionMillis >= timings.endMs)) {
          handleSurahEnd();
          return;
        }

        const verseStart = timings.starts[index];
        const verseEnd = timings.starts[index + 1] ?? timings.endMs;
        currentVerseRef.current = verse;
        positionListenersRef.current.forEach(listener => listener(verse.id, positionMillis - verseStart));
        setAudioState(prev => {
          const isPlaying = status.playing || false;
          const duration = verseEnd - verseStart;
          if (prev.isPlaying === isPlaying && prev.currentVerse === verse && prev.duration === duration
            && prev.page?.number === page && prev.page.verseKnown && !prev.isLoading) return prev;
          return {
            ...prev, isPlaying, currentVerse: verse, duration, position: positionMillis - verseStart, isLoading: false,
            page: { number: page, verseKnown: true },
          };
        });
      });
      const commandSubscription = onLockScreenCommand(player, command => lockCommandRef.current(command));
      detachRef.current = () => {
        meter.flush();
        statusSubscription.remove();
        commandSubscription.remove();
      };

      setAudioState(prev => ({
        ...prev,
        currentVerse: firstVerse,
        isPlaying: !pausedRef.current,
        isLoading: false,
        page: { number: startPage, verseKnown: true },
      }));
    } catch (error) {
      console.error('Error playing surah audio:', error);
      releasePrevious();
      if (myToken === playTokenRef.current) void stop();
    }
  };

  // Play preview with specific reciter without changing settings
  const playPreviewWithReciter = async (verse: VerseType, reciterId: string) => {
    try {
      // Stop any current audio
      void stop();
      // Another preview, a verse or a stop takes a newer token; this one then gives up
      const myToken = ++playTokenRef.current;

      const reciter = availableReciters.find(r => r.id === reciterId);
      if (!reciter) {
        console.warn('Reciter not found:', reciterId);
        return;
      }

      const audioUri = getVerseAudioUrl(verse.surahNumber, verse.number, reciter.folder);

      // Check if audio file exists
      try {
        const response = await fetch(audioUri, { method: 'HEAD' });
        if (myToken !== playTokenRef.current) return;
        if (!response.ok) {
          throw new Error(`Audio file not found: ${audioUri}`);
        }
      } catch (error) {
        if (myToken !== playTokenRef.current) return;
        logger.debug(`Preview audio file not available: ${audioUri}. Using simulation mode.`);
        // Show preview as playing but with simulation
        setAudioState(prev => ({
          ...prev,
          isPlaying: true,
          currentVerse: verse,
          isLoading: false,
        }));

        // Simulate playback duration (3 seconds for preview)
        setTimeout(() => {
          if (myToken !== playTokenRef.current) return;
          setAudioState(prev => ({
            ...prev,
            isPlaying: false,
            currentVerse: null,
          }));
        }, 3000);
        return;
      }

      setAudioState(prev => ({ ...prev, isPlaying: true, isLoading: true, currentVerse: verse }));

      // Create and play the preview sound
      const previewSound = await createSoundWithTimeout(audioUri, settings.playbackRate);
      if (myToken !== playTokenRef.current) {
        releasePlayer(previewSound);
        return;
      }
      if (!pausedRef.current) previewSound.play();

      soundRef.current = previewSound;
      setSound(previewSound);
      setAudioState(prev => ({
        ...prev,
        isPlaying: !pausedRef.current,
        isLoading: false,
        currentVerse: verse,
      }));

      // Set up playback status update for preview
      const previewSubscription = onStatus(previewSound, (status) => {
        if (myToken !== playTokenRef.current) return;
        if (status.didJustFinish) {
          previewSubscription.remove();
          detachRef.current = null;
          // Preview finished, reset state
          setAudioState(prev => ({
            ...prev,
            isPlaying: false,
            currentVerse: null,
            position: 0,
          }));
          releasePlayer(previewSound);
          soundRef.current = null;
          setSound(null);
        } else {
          setAudioState(prev => ({
            ...prev,
            position: (status.currentTime || 0) * 1000,
            duration: (status.duration || 0) * 1000,
          }));
        }
      });
      detachRef.current = () => previewSubscription.remove();

    } catch (error) {
      console.error('Error playing preview:', error);
      setAudioState(prev => ({
        ...prev,
        isPlaying: false,
        isLoading: false,
        currentVerse: null,
      }));
    }
  };

  // Previous/next for controls that show the verse (the subtitle window). They go by verse in a page or surah file
  // too, where the media notification, which names the page, turns the page.
  const skip = useCallback((command: LockScreenCommand) => {
    if (pageRef.current === null || !stepVerseInFileRef.current(command)) lockCommandRef.current(command);
  }, []);

  return {
    audioState,
    playVerse: playVerseFromUser,
    playPage,
    playFromVerse,
    toggleFromVerse,
    pause,
    resume,
    stop,
    togglePlayPause,
    skip,
    toggleVerse,
    changePlaybackRate,
    setVersesForAutoplay,
    startRepeat,
    changeRepeat,
    cancelRepeat,
    repeatSession,
    playPreviewWithReciter,
    subscribeToPosition,
  };
};
