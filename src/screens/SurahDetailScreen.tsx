import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, Platform, StyleSheet } from 'react-native';
import { FlatList, ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FontSizeToggle } from '@msarinc/ui';
import { Verse } from '@/components/Verse';
import { PaginatedVerseView } from '@/components/PaginatedVerseView';
import { AppHeader } from '@/components/AppHeader';
import { SurahDownloadButton } from '@/components/SurahDownloadButton';
import { getReciter } from '@/constants/reciters';
import { isDownloadableReciter } from '@/utils/offlineAudioUnits';
import { LoadingView } from '@/components/LoadingView';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useUserData } from '@/contexts/UserDataContext';
import { useGuideOpened } from '@/services/guide';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { useTranslation } from 'react-i18next';
import { Surah, Verse as VerseType } from '@/types';
import { SURAH_FONT_SIZE } from '@/constants/fonts';
import { loadSurah } from '@/data/quranData';
import { useDataAvailability } from '@/contexts/DataAvailabilityContext';
import { QuranDataRequired } from '@/components/QuranDataRequired';
import logger from '@/utils/logger';
import { getSurahName } from '@/utils/surahName';
import { followAlignment } from '@/utils/playbackFollow';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useStableMethods } from '@/hooks/useStableMethods';

// A verse counts as last read once it has stayed in view this long, so scrolling past doesn't save
const LAST_READ_SAVE_DELAY_MS = 3000;

// Verses kept drawn around the screen: few while reading, so old phones scroll freely; many while the list walks to
// a verse far down, which it can only reach by drawing what comes before it
const FIRST_VERSES = 8;
const READING_WINDOW = { maxToRenderPerBatch: 6, windowSize: 9 };
const SEEKING_WINDOW = { maxToRenderPerBatch: 50, windowSize: 31 };
const SEEK_RETRY_MS = 150;
/** A verse not reached by then is walked to in view */
const PLACING_AT_MOST_MS = 3000;

interface SurahDetailScreenProps {
  route: {
    params: {
      surah: Surah;
      verseIndex?: number;
    };
  };
  navigation: any;
  updateVerseUrl?: (surah: Surah, verseIndex?: number) => void;
}

export const SurahDetailScreen: React.FC<SurahDetailScreenProps> = ({
  route,
  navigation,
  updateVerseUrl
}) => {
  const { surah: basicSurah } = route.params;
  const [surah, setSurah] = useState<Surah>(basicSurah);
  const [loading, setLoading] = useState(false);
  const [isUserScrolling, setIsUserScrolling] = useState(false);
  // Persist current verse index for the active surah to survive remounts
  const [currentPaginatedIndex, setCurrentPaginatedIndex] = useState<number>(route.params.verseIndex ?? 0);
  // First verse in view in the scrolling (non-paginated) layouts
  const [visibleVerseIndex, setVisibleVerseIndex] = useState<number>(route.params.verseIndex ?? 0);
  const { settings, updateSettings } = useSettings();
  const { common } = useTheme();
  const { t } = useTranslation();
  const { isDataAvailable } = useDataAvailability();
  const { addToLastRead } = useUserData();
  const { audioState, playFromVerse, stop, setVersesForAutoplay } = useGlobalAudio();
  const flatListRef = useRef<FlatList>(null);
  const webScrollRef = useRef<ScrollView>(null);
  // Attempts to reach a verse that wasn't rendered yet (see onScrollToIndexFailed)
  const scrollRetries = useRef(0);
  const initialScrollDone = useRef(false);
  const [seeking, setSeeking] = useState(false);
  // Hidden until the list is at the verse it opens on, so it isn't seen moving there
  const [placing, setPlacing] = useState(!settings.usePaginatedView && (route.params.verseIndex ?? 0) > 0);
  const seekTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (seekTimer.current) clearTimeout(seekTimer.current); }, []);
  // Native list rows, measured to see whether the recited verse is already in view
  const verseRows = useRef(new Map<number, View>()).current;
  const reduceMotion = useReduceMotion();
  const { goToSurahVerse } = useNavigationHelpers();
  // Surah of the last verse audio played, to tell autoplay moving on from the user opening another surah
  const lastAudioSurahRef = useRef(audioState.currentVerse?.surahNumber);

  useEffect(() => {
    let cancelled = false;
    const loadSurahData = async () => {
      try {
        // Auto-disable audio tracking when navigating to a different surah
        if (settings.audioTrackingEnabled && audioState.currentVerse &&
          audioState.currentVerse.surahNumber !== basicSurah.number) {
          updateSettings({ audioTrackingEnabled: false });
        }

        // Load the full surah with verses if not already loaded
        if (basicSurah.verses.length === 0) {
          setLoading(true);
          const loadedSurah = await loadSurah(basicSurah.number);
          if (cancelled) return;
          if (loadedSurah) {
            setSurah(loadedSurah);
            // Set verses for autoplay functionality
            // Only update autoplay list if we're not playing another surah
            if (!audioState.currentVerse || audioState.currentVerse.surahNumber === loadedSurah.number) {
              setVersesForAutoplay(loadedSurah.verses);
            }
          }
        } else {
          setSurah(basicSurah);
          // Set verses for autoplay functionality
          if (!audioState.currentVerse || audioState.currentVerse.surahNumber === basicSurah.number) {
            setVersesForAutoplay(basicSurah.verses);
          }
        }
      } catch (error) {
        console.error('Error loading surah verses:', error);
      } finally {
        // A failed load must not leave the screen on the loader forever
        if (!cancelled) setLoading(false);
      }
    };

    void loadSurahData();
    // Reset the persisted index when the surah changes
    setCurrentPaginatedIndex(route.params.verseIndex ?? 0);
    return () => {
      cancelled = true;
    };
    // We only want to react to surah changes (by number). Avoid function-identity churn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basicSurah.number, isDataAvailable]);

  // Update URL when component mounts or verse index changes
  useEffect(() => {
    if (updateVerseUrl && surah) {
      const verseIndex = route.params.verseIndex ?? 0;
      updateVerseUrl(surah, verseIndex);
    }
  }, [basicSurah.number, route.params.verseIndex, updateVerseUrl, surah]);

  // Follow the audio into the next surah: when tracking is on and playback moves on from the surah on screen, open the new one
  useEffect(() => {
    const playingVerse = audioState.currentVerse;
    if (!playingVerse) return;
    const previousSurah = lastAudioSurahRef.current;
    lastAudioSurahRef.current = playingVerse.surahNumber;
    if (!settings.audioTrackingEnabled || previousSurah !== basicSurah.number || playingVerse.surahNumber === basicSurah.number) return;
    void goToSurahVerse(playingVerse.surahNumber, playingVerse.number - 1, true);
    // Only react to the playing surah changing; the screen's own surah changes are handled above
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioState.currentVerse?.surahNumber]);

  useEffect(() => {
    if (!placing) return;
    const timer = setTimeout(() => setPlacing(false), PLACING_AT_MOST_MS);
    return () => clearTimeout(timer);
  }, [placing]);

  /** Goes to the verse the page opens on; a miss goes on in onScrollToIndexFailed, which runs within the call */
  const { placeAt } = useStableMethods({
    placeAt: (index: number) => {
      const misses = scrollRetries.current;
      flatListRef.current?.scrollToIndex({ index: Math.min(index, surah.verses.length - 1), animated: false, viewPosition: 0 });
      if (scrollRetries.current === misses) setPlacing(false);
    },
  });

  // Scroll to bookmark/verse index on load (non-paginated view)
  useEffect(() => {
    const targetIndex = route.params.verseIndex;
    if (settings.usePaginatedView || initialScrollDone.current) return;
    if (surah.verses.length === 0) return;
    // Only on load: the index changes later as the reader scrolls, and that must not move the list
    initialScrollDone.current = true;
    if (targetIndex === undefined || targetIndex === 0) return;
    const timer = setTimeout(() => {
      if (Platform.OS === 'web') {
        // Web: all items already in DOM via ScrollView, scrollIntoView works directly
        (typeof document !== 'undefined') &&
          document.getElementById(`verse-item-${targetIndex}`)?.scrollIntoView({ block: 'start' });
        setPlacing(false);
      } else {
        scrollRetries.current = 0;
        placeAt(targetIndex);
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [surah.verses.length, route.params.verseIndex, settings.usePaginatedView, placeAt]);

  // Brings the recited verse into view; one that is already wholly visible stays where it is
  const followVerse = useCallback((index: number) => {
    if (Platform.OS === 'web') {
      if (typeof document === 'undefined') return;
      const element = document.getElementById(`verse-item-${index}`);
      const container = (webScrollRef.current as any)?.getScrollableNode?.() as HTMLElement | undefined;
      if (!element || !container) return;
      const view = container.getBoundingClientRect();
      const rect = element.getBoundingClientRect();
      const block = followAlignment(rect.top - view.top, rect.height, view.height);
      if (block) element.scrollIntoView({ block, behavior: reduceMotion ? 'auto' : 'smooth' });
      return;
    }
    const scrollTo = (align: 'start' | 'center') => {
      scrollRetries.current = 0;
      flatListRef.current?.scrollToIndex({ index, animated: !reduceMotion, viewPosition: align === 'start' ? 0 : 0.5 });
    };
    const list = (flatListRef.current as any)?.getNativeScrollRef?.();
    const row = verseRows.get(index);
    // Not rendered yet: there is nothing to measure
    if (!row || !list?.measureInWindow) return scrollTo('center');
    list.measureInWindow((_x: number, listTop: number, _width: number, listHeight: number) => {
      row.measureInWindow((_rowX, rowTop, _rowWidth, rowHeight) => {
        const align = followAlignment(rowTop - listTop, rowHeight, listHeight);
        if (align) scrollTo(align);
      });
    });
  }, [reduceMotion, verseRows]);

  // Auto-scroll effect: scroll to the currently playing verse in non-paginated mode
  useEffect(() => {
    if (!settings.audioTrackingEnabled || !audioState.currentVerse || !audioState.isPlaying || settings.usePaginatedView || isUserScrolling) return;

    const timeoutId = setTimeout(() => {
      const playingVerseIndex = surah.verses.findIndex(verse =>
        verse.surahNumber === audioState.currentVerse!.surahNumber &&
        verse.number === audioState.currentVerse!.number
      );
      if (playingVerseIndex !== -1) followVerse(playingVerseIndex);
    }, 50);

    return () => clearTimeout(timeoutId);
  }, [audioState.currentVerse, audioState.isPlaying, settings.audioTrackingEnabled, settings.usePaginatedView, surah.verses, isUserScrolling, followVerse]);

  const readingIndex = settings.usePaginatedView ? currentPaginatedIndex : visibleVerseIndex;
  useEffect(() => {
    const verse = surah.verses[readingIndex];
    if (!verse) return;
    const timer = setTimeout(() => {
      const verseText = verse.allTranslations?.[settings.favoriteTranslation] || verse.translation || '';
      void addToLastRead(verse.surahNumber, verse.number, getSurahName(t, surah), verseText);
    }, LAST_READ_SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [surah, readingIndex, settings.favoriteTranslation, addToLastRead, t]);

  const handleVersePress = (verse: VerseType) => {
    // Temporarily disable auto-tracking when user manually selects a verse
    setIsUserScrolling(true);

    const isCurrentVersePlaying = audioState.currentVerse?.surahNumber === verse.surahNumber &&
      audioState.currentVerse?.number === verse.number &&
      audioState.isPlaying;

    if (isCurrentVersePlaying) {
      // If this verse is currently playing, stop it
      void stop();
    } else {
      // Starting to play a verse turns tracking on, so the screen follows the recitation
      if (!settings.audioTrackingEnabled) {
        updateSettings({ audioTrackingEnabled: true });
      }

      // If this verse is not playing, read on from it (continuously when continuous reading is on)
      void playFromVerse(verse);
    }

    // Re-enable auto-tracking after a delay
    setTimeout(() => setIsUserScrolling(false), 2000);
  };
  // The same function on every render, so only the verse card that changes is drawn again
  const { onVersePlay } = useStableMethods({ onVersePlay: handleVersePress });

  // Scrolling by hand while a verse plays turns tracking off, so the list stays where the user put it instead of
  // jumping back to the recited verse; the tracking button on the audio bar turns it back on
  const handleScrollBeginDrag = () => {
    if (settings.audioTrackingEnabled && audioState.isPlaying) {
      updateSettings({ audioTrackingEnabled: false });
    }
  };

  // A page recording whose verse timing is unknown marks no verse (currentVerse is then only the page's first verse)
  const isVerseCurrentlyPlaying = (verse: VerseType) => {
    return (!audioState.page || audioState.page.verseKnown) &&
      audioState.currentVerse?.surahNumber === verse.surahNumber &&
      audioState.currentVerse?.number === verse.number &&
      audioState.isPlaying;
  };

  const handleVerseChange = useCallback((verseIndex: number) => {
    // Update URL to reflect current verse
    if (updateVerseUrl) {
      updateVerseUrl(surah, verseIndex);
    }

    // Don't auto-play on verse change in paginated view
    // Users can manually tap the play button if they want to hear the verse
    logger.debug('Verse changed to:', verseIndex + 1, 'in surah:', surah.number);
    // Persist current index so PaginatedVerseView remounts won't reset to 0
    setCurrentPaginatedIndex(verseIndex);
  }, [updateVerseUrl, surah]);

  // Tracks the first verse on screen (native list); the effect below records it
  const onViewableItemsChanged = useRef(({ viewableItems }: any) => {
    if (viewableItems.length > 0 && typeof viewableItems[0].index === 'number') {
      setVisibleVerseIndex(viewableItems[0].index);
    }
  }).current;

  // The list's position goes into the URL and the history entry, so coming back reopens the verse being read
  useEffect(() => {
    if (settings.usePaginatedView || !updateVerseUrl || surah.verses.length === 0) return;
    updateVerseUrl(surah, visibleVerseIndex);
  }, [visibleVerseIndex, settings.usePaginatedView, updateVerseUrl, surah]);

  // Web renders every verse in a plain ScrollView (no viewability callbacks), so find the first
  // verse still below the top edge of the scroll area by binary search over the verse elements
  const handleWebScroll = useCallback(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    // react-native-web's scroll event carries no target; the DOM node comes from the ScrollView
    const container = (webScrollRef.current as any)?.getScrollableNode?.() as HTMLElement | null;
    if (!container?.getBoundingClientRect) return;
    const topEdge = container.getBoundingClientRect().top;
    let low = 0;
    let high = surah.verses.length - 1;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      const el = document.getElementById(`verse-item-${mid}`);
      if (el && el.getBoundingClientRect().bottom > topEdge) high = mid;
      else low = mid + 1;
    }
    setVisibleVerseIndex(low);
  }, [surah.verses.length]);

  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 50,
    minimumViewTime: 300
  }).current;

  // The verse the tour shows: the one the screen opened at, or the one being read when the info button opens it
  const [guidedIndex, setGuidedIndex] = useState(() => route.params.verseIndex ?? 0);
  const guideOpened = useGuideOpened('reading');
  const [wasGuideOpened, setWasGuideOpened] = useState(guideOpened);
  if (guideOpened !== wasGuideOpened) {
    setWasGuideOpened(guideOpened);
    if (guideOpened) setGuidedIndex(visibleVerseIndex);
  }
  const renderVerse = ({ item, index }: { item: VerseType; index: number }) => (
    <View
      nativeID={`verse-item-${index}`}
      // Android would otherwise flatten the wrapper away, leaving nothing to measure
      collapsable={false}
      ref={row => { if (row) verseRows.set(index, row); else verseRows.delete(index); }}
    >
      <Verse
        verse={item}
        isPlaying={isVerseCurrentlyPlaying(item)}
        onPlayPress={onVersePlay}
        surahVerseCount={surah.verses.length > 0 ? surah.verses.length : surah.verseCount}
        showBookmarkButton
        guided={index === guidedIndex}
        navigation={navigation}
      />
    </View>
  );

  // Memoize styles to prevent re-creation on every render

  const fontSize = settings.surahFontSize;
  const decreaseFontSize = () => updateSettings({ surahFontSize: Math.max(SURAH_FONT_SIZE.min, fontSize - SURAH_FONT_SIZE.step) });
  const increaseFontSize = () => updateSettings({ surahFontSize: Math.min(SURAH_FONT_SIZE.max, fontSize + SURAH_FONT_SIZE.step) });

  if (!isDataAvailable) return <QuranDataRequired navigation={navigation} />;

  return (
    <SafeAreaView edges={['left', 'right']} style={common.container}>
      {loading ? (
        <LoadingView
          text={t('surahDetailScreen.loadingVerses')}
          note={t('surahDetailScreen.loadingNote')}
        />
      ) : (
        <>
          <AppHeader
            showReciter
            // Only reciters that can be saved for offline listening get the download button
            extraControls={isDownloadableReciter(getReciter(settings.selectedReciter)) ? <SurahDownloadButton surahNumber={surah.number} /> : undefined}
            title={surah.arabicName}
            subtitle={`${getSurahName(t, surah)} • ${t('surahInfo.verseCount', { count: surah.verseCount })} • ${t(`surahInfo.${surah.revelationPlace}`)}`}
            showBackButton={true}
            onBackPress={() => navigation.goBack()}
            showHomeButton={true}
            onHomePress={() => navigation.navigate('Main')}
            fontSizeToggle={
              <FontSizeToggle
                onDecrease={decreaseFontSize}
                onIncrease={increaseFontSize}
                disabledDecrease={fontSize <= SURAH_FONT_SIZE.min}
                disabledIncrease={fontSize >= SURAH_FONT_SIZE.max}
                labels={{
                  decrease: t('surahDetailScreen.decreaseFontSize'),
                  increase: t('surahDetailScreen.increaseFontSize'),
                }}
              />
            }
          />

          {/* Conditional rendering based on settings */}
          {settings.usePaginatedView ? (
            <PaginatedVerseView
              verses={surah.verses}
              initialVerseIndex={currentPaginatedIndex}
              onVerseChange={handleVerseChange}
              navigation={navigation}
            />
          ) : Platform.OS === 'web' ? (
            // Web: ScrollView renders all items immediately — no virtualization,
            // so scrollIntoView works reliably for bookmark navigation
            <ScrollView
              ref={webScrollRef}
              style={placing && styles.placing}
              contentContainerStyle={common.pbXl}
              showsVerticalScrollIndicator={false}
              onScroll={handleWebScroll}
              scrollEventThrottle={200}
              onScrollBeginDrag={handleScrollBeginDrag}
            >
              {surah.verses.map((item, index) => (
                <View key={`${item.surahNumber}-${item.number}`} nativeID={`verse-item-${index}`}>
                  <Verse
                    verse={item}
                    isPlaying={isVerseCurrentlyPlaying(item)}
                    onPlayPress={onVersePlay}
                    surahVerseCount={surah.verses.length > 0 ? surah.verses.length : surah.verseCount}
                    showBookmarkButton
                    guided={index === guidedIndex}
                    navigation={navigation}
                  />
                </View>
              ))}
            </ScrollView>
          ) : (
            <FlatList
              ref={flatListRef}
              style={placing && styles.placing}
              data={surah.verses}
              renderItem={renderVerse}
              keyExtractor={(item) => `${item.surahNumber}-${item.number}`}
              contentContainerStyle={common.pbXl}
              showsVerticalScrollIndicator={false}
              initialNumToRender={FIRST_VERSES}
              {...(seeking ? SEEKING_WINDOW : READING_WINDOW)}
              onViewableItemsChanged={onViewableItemsChanged}
              viewabilityConfig={viewabilityConfig}
              onScrollBeginDrag={handleScrollBeginDrag}
              onScrollToIndexFailed={(info) => {
                // The verse isn't measured yet. Jumping by the average height overshot or fell short on surahs whose
                // verses grow longer (Bakara 2:280 landed near 2:70), so walk forward instead: land on the furthest
                // verse measured so far, which renders the next stretch, then try the target again.
                if (scrollRetries.current >= 60) {
                  setPlacing(false);
                  return;
                }
                scrollRetries.current++;
                setSeeking(true);
                if (seekTimer.current) clearTimeout(seekTimer.current);
                const reached = info.highestMeasuredFrameIndex;
                if (reached >= 0) {
                  flatListRef.current?.scrollToIndex({ index: reached, animated: false, viewPosition: 0 });
                } else {
                  flatListRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false });
                }
                setTimeout(() => {
                  placeAt(info.index);
                  // Another miss clears this timer: it only runs once the verse is reached
                  seekTimer.current = setTimeout(() => setSeeking(false), SEEK_RETRY_MS * 4);
                }, SEEK_RETRY_MS);
              }}
            />
          )}
          {/* Only a verse far down takes long enough to need it */}
          {placing && seeking && <LoadingView style={[StyleSheet.absoluteFill, styles.untouchable]} />}
        </>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  untouchable: { pointerEvents: 'none' },
  placing: { opacity: 0, pointerEvents: 'none' },
});
