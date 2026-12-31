import { logPageRead, PAGE_READ_DWELL_MS } from '@/services/activityLog';
import { useUserData } from '@/contexts/UserDataContext';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, GestureResponderEvent, LayoutChangeEvent, Pressable, View, Text, TouchableOpacity, useWindowDimensions } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { FontSizeToggle } from '@msarinc/ui';
import { ArabicText } from '@/components/ArabicText';
import { AppHeader } from '@/components/AppHeader';
import { LoadingView } from '@/components/LoadingView';
import { TranslationPickerModal, TranslationPickerOption } from '@/components/TranslationPickerModal';
import { MushafPager } from '@/components/MushafPager';
import { SurahBand } from '@/components/SurahBand';
import { VerseActionBar } from '@/components/VerseActionBar';
import { FocusVerseView } from '@/components/FocusVerseView';
import { AudioOptionsSheet } from '@/components/AudioOptionsSheet';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { Verse as VerseType, WordTranslation } from '@/types';
import { loadSurah } from '@/data/quranData';
import { useDataAvailability } from '@/contexts/DataAvailabilityContext';
import { QuranDataRequired } from '@/components/QuranDataRequired';
import { getPageForVerse, getVerseRangesForPage, TOTAL_MUSHAF_PAGES } from '@/data/pageMapping';
import { hasContinuousPageAudio } from '@/constants/reciters';
import { getSurahNameByNumber } from '@/utils/surahName';
import { formatVerseNumber } from '@/utils/numerals';
import { getWordSegments } from '@/utils/arabicText';
import { TajweedVerseText } from '@/components/TajweedText';
import { WordRootModal } from '@/components/WordRootModal';
import { useVerseContextMenu } from '@/components/VerseContextMenu';
import { markPersonalHatimPage } from '@/services/personalHatim';
import { usePageSwipe } from '@/hooks/usePageSwipe';
import { createStyles } from './QuranPageScreen.styles';
import { guideTarget } from '@/services/guide';

/** Time on a page after which it counts as read for a personal hatim (the last page has no next to turn to) */
const HATIM_PAGE_READ_MS = 60_000;

/** A page read from the device sooner than this replaces the last one without a loader in between */
const LOADER_DELAY_MS = 250;
/** Room kept between a tapped verse and the action bar under it */
const TAP_CLEARANCE = 48;

const MIN_FONT_SIZE = 18;
const MAX_FONT_SIZE = 44;
const FONT_SIZE_STEP = 2;

const NO_TRANSLATION_ID = '';
const WORD_BY_WORD_TRANSLATION_ID = '__word_by_word__';

interface PageSegment {
  surahNumber: number;
  isSurahStart: boolean;
  verses: VerseType[];
}

interface QuranPageScreenProps {
  route: {
    params: {
      pageNumber?: number;
      /** Reading for this personal hatim: pages read in order move it on */
      hatimId?: string;
    };
  };
  navigation: any;
  updatePageUrl?: (pageNumber: number) => void;
}

export const QuranPageScreen: React.FC<QuranPageScreenProps> = ({
  route,
  navigation,
  updatePageUrl,
}) => {
  const [pageNumber, setPageNumber] = useState(
    Math.min(Math.max(route.params.pageNumber ?? 1, 1), TOTAL_MUSHAF_PAGES)
  );
  const [segments, setSegments] = useState<PageSegment[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedWord, setSelectedWord] = useState<WordTranslation | null>(null);
  const [translationModalVisible, setTranslationModalVisible] = useState(false);
  const { common } = useTheme();
  const { t } = useTranslation();
  const { settings, updateSettings, availableTranslations, availableReciters } = useSettings();
  const styles = useThemedStyles(createStyles);
  const { audioState, playFromVerse, playPage, stop, togglePlayPause, setVersesForAutoplay } = useGlobalAudio();

  // Reciters with whole-page files (or surah files with verse timings) read the page as one continuous recording,
  // unless verse by verse is chosen
  const reciter = availableReciters.find(r => r.id === settings.selectedReciter);
  const readWholePages = hasContinuousPageAudio(reciter) && settings.pageAudioMode !== 'verse';

  const playing = audioState.currentVerse;
  const playingPage = audioState.page ?? null;
  const isOnPage = (verse: { surahNumber: number; number: number } | null) =>
    !!verse && segments.some(seg => seg.surahNumber === verse.surahNumber && seg.verses.some(v => v.number === verse.number));
  // A page recording whose verse timing is unknown highlights no verse (only the play button shows it plays)
  const isPlayingVerse = (verse: VerseType) =>
    (!playingPage || playingPage.verseKnown) && playing?.surahNumber === verse.surahNumber && playing?.number === verse.number;
  // The page being read right now, by a page recording or verse by verse
  const isReadingThisPage = playingPage ? playingPage.number === pageNumber : isOnPage(playing);

  // Reads on from a verse (or stops it while it plays): from its place in the page recording with
  // continuous reading, otherwise verse by verse, autoplay then running through the verse's whole surah, not just
  // this page, so the recitation carries on across pages.
  const playOrStop = async (verse: VerseType) => {
    if (isPlayingVerse(verse) && audioState.isPlaying) {
      void stop();
      return;
    }
    const surah = await loadSurah(verse.surahNumber);
    if (surah) setVersesForAutoplay(surah.verses);
    void playFromVerse(verse);
  };

  // The pager's play button: pauses or resumes the reading of this page, otherwise reads the page (its recording,
  // or verse by verse from its first verse)
  const handlePagePlay = () => {
    // A page recording plays while verse by verse was chosen (or the other way round): start over the chosen way.
    // A surah without timings is read verse by verse even when continuous reading is chosen.
    const sameMode = !!playingPage === readWholePages || (!playingPage && !!reciter?.surahAudio && !reciter.pageAudioFolder);
    if (isReadingThisPage && sameMode) {
      void togglePlayPause();
    } else if (focusMode && focusVerse) {
      void playFrom(focusVerse);
    } else if (readWholePages) {
      void playPage(pageNumber);
    } else if (segments[0]?.verses[0]) {
      void playOrStop(segments[0].verses[0]);
    }
  };
  // Web: a right click on a verse offers its actions at the pointer
  const verseMenu = useVerseContextMenu({
    onPlay: playOrStop,
    isPlaying: verse => isPlayingVerse(verse) && audioState.isPlaying,
    navigation,
    translation: settings.quranPageTranslation || undefined,
  });

  const pagePlaying = isReadingThisPage && audioState.isPlaying;

  // One-verse view (mukabele look): the verse being recited, or the one the reader turned to, fills the screen
  const [focusMode, setFocusMode] = useState(false);
  const [focusIndex, setFocusIndex] = useState(0);
  const pageVerses = useMemo(() => segments.flatMap(seg => seg.verses), [segments]);
  const focusVerse = pageVerses[Math.min(focusIndex, pageVerses.length - 1)];
  // Where to land after the swipe that turned the page, and whether the recitation goes on from there
  const pendingFocusRef = useRef<{ at: 'first' | 'last'; play: boolean } | null>(null);

  const playFrom = async (verse: VerseType) => {
    const surah = await loadSurah(verse.surahNumber);
    if (surah) setVersesForAutoplay(surah.verses);
    void playFromVerse(verse);
  };

  const stepVerse = (step: 1 | -1) => {
    const next = focusIndex + step;
    const reciting = audioState.isPlaying && isReadingThisPage;
    if (next >= 0 && next < pageVerses.length) {
      setFocusIndex(next);
      if (reciting) void playFrom(pageVerses[next]);
      return;
    }
    const target = pageNumber + step;
    if (target < 1 || target > TOTAL_MUSHAF_PAGES) return;
    pendingFocusRef.current = { at: step === 1 ? 'first' : 'last', play: reciting };
    setPageNumber(target);
  };
  const hasStep = (step: 1 | -1) => {
    const next = focusIndex + step;
    if (next >= 0 && next < pageVerses.length) return true;
    return step === 1 ? pageNumber < TOTAL_MUSHAF_PAGES : pageNumber > 1;
  };

  // Tapping a verse opens its actions in the page bar's place; a second tap closes them
  const [selectedVerse, setSelectedVerse] = useState<VerseType | null>(null);
  const [jumpVisible, setJumpVisible] = useState(false);
  const { height: windowHeight } = useWindowDimensions();
  const pageScrollRef = useRef<ScrollView>(null);
  const scrollOffset = useRef(0);
  const tapY = useRef(0);
  const isSelected = (verse: VerseType) => selectedVerse?.id === verse.id;
  const selectVerse = (verse: VerseType, event?: GestureResponderEvent) => {
    tapY.current = event?.nativeEvent.pageY ?? 0;
    setSelectedVerse(current => (current?.id === verse.id ? null : verse));
  };
  // A verse tapped low on the page would end up under the bar: the page moves up by what is covered
  const clearActionBar = (event: LayoutChangeEvent) => {
    const covered = tapY.current + TAP_CLEARANCE - (windowHeight - event.nativeEvent.layout.height);
    tapY.current = 0;
    if (covered > 0) pageScrollRef.current?.scrollTo({ y: scrollOffset.current + covered, animated: true });
  };
  // Another page, or another verse in the one-verse view, leaves the selection behind
  useEffect(() => {
    setSelectedVerse(null);
    scrollOffset.current = 0;
  }, [pageNumber, focusMode, focusIndex]);

  // A page that stays open a few seconds counts as read, for the yearly recap
  useEffect(() => {
    if (loading || pageVerses.length === 0) return;
    const timer = setTimeout(() => logPageRead(pageVerses[0]?.surahNumber), PAGE_READ_DWELL_MS);
    return () => clearTimeout(timer);
  }, [pageNumber, loading, pageVerses]);

  // A new page opens on its first verse, or where the swipe that turned it was heading
  useEffect(() => {
    if (loading || pageVerses.length === 0) return;
    const pending = pendingFocusRef.current;
    pendingFocusRef.current = null;
    const index = pending?.at === 'last' ? pageVerses.length - 1 : 0;
    setFocusIndex(index);
    if (pending?.play) void playFrom(pageVerses[index]);
    // Only a new page matters here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageVerses]);

  // The recitation moves the view along
  useEffect(() => {
    if (!focusMode || !playing || (playingPage && !playingPage.verseKnown)) return;
    const index = pageVerses.findIndex(v => v.surahNumber === playing.surahNumber && v.number === playing.number);
    if (index >= 0) setFocusIndex(index);
  }, [focusMode, playing?.surahNumber, playing?.number, pageVerses]); // eslint-disable-line react-hooks/exhaustive-deps
  // The global audio bar steps aside on this screen: the pager is the audio bar, with the rest in a sheet
  const [audioOptionsVisible, setAudioOptionsVisible] = useState(false);
  const pageVerseIds = useMemo(() => segments.flatMap(seg => seg.verses.map(v => v.id)), [segments]);

  // Follow the recitation: when it moves on from this page to another, turn to that one. Turning pages by hand
  // while it plays elsewhere doesn't pull the reader back.
  const readingPage = playingPage?.number ?? (playing ? getPageForVerse(playing.surahNumber, playing.number) : null);
  const lastReadingPageRef = useRef(readingPage);
  useEffect(() => {
    const previous = lastReadingPageRef.current;
    lastReadingPageRef.current = readingPage;
    if (readingPage && previous === pageNumber && readingPage !== pageNumber) setPageNumber(readingPage);
    // Only the page being read changing matters here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readingPage]);

  // Turning tracking on in the audio bar opens the page being read
  const trackingOn = settings.audioTrackingEnabled;
  const lastTrackingRef = useRef(trackingOn);
  useEffect(() => {
    const wasOn = lastTrackingRef.current;
    lastTrackingRef.current = trackingOn;
    if (trackingOn && !wasOn && readingPage && readingPage !== pageNumber) setPageNumber(readingPage);
    // Only tracking being switched on matters here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackingOn]);

  // The favorite and the translations chosen in the settings come first, each with a note saying why
  const { favoriteTranslation, selectedTranslations } = settings;
  const translationOptions: TranslationPickerOption[] = useMemo(() => {
    const pinned = [favoriteTranslation, ...selectedTranslations.filter(name => name !== favoriteTranslation)]
      .filter(name => availableTranslations.includes(name));
    return [
      { id: NO_TRANSLATION_ID, label: t('quranPageScreen.noTranslation') },
      { id: WORD_BY_WORD_TRANSLATION_ID, label: t('quranPageScreen.wordByWordTranslation') },
      ...pinned.map(name => ({
        id: name,
        label: name,
        note: t(name === favoriteTranslation ? 'quranPageScreen.favoriteTranslationNote' : 'quranPageScreen.selectedTranslationNote'),
      })),
      ...availableTranslations.filter(name => !pinned.includes(name)).map(name => ({ id: name, label: name })),
    ];
  }, [availableTranslations, favoriteTranslation, selectedTranslations, t]);

  const selectedTranslationLabel = translationOptions.find(o => o.id === settings.quranPageTranslation)?.label
    ?? t('quranPageScreen.noTranslation');

  // Opened without a page (from the menu): pick up where the reader left off, on this device or another
  const { quranPage, quranPageReady, saveQuranPage } = useUserData();
  const [pageRestored, setPageRestored] = useState(route.params.pageNumber !== undefined);
  useEffect(() => {
    if (pageRestored || !quranPageReady) return;
    if (quranPage) setPageNumber(Math.min(Math.max(quranPage, 1), TOTAL_MUSHAF_PAGES));
    setPageRestored(true);
  }, [pageRestored, quranPageReady, quranPage]);

  useEffect(() => {
    if (pageRestored) saveQuranPage(pageNumber);
  }, [pageNumber, pageRestored, saveQuranPage]);

  // Follow external navigation (back/forward) to a different page
  useEffect(() => {
    const targetPage = route.params.pageNumber;
    if (targetPage !== undefined && targetPage !== pageNumber) {
      setPageNumber(Math.min(Math.max(targetPage, 1), TOTAL_MUSHAF_PAGES));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.params.pageNumber]);

  const { isDataAvailable } = useDataAvailability();

  useEffect(() => {
    let cancelled = false;

    const loadPage = async () => {
      const loader = setTimeout(() => { if (!cancelled) setLoading(true); }, LOADER_DELAY_MS);
      updatePageUrl?.(pageNumber);

      const ranges = getVerseRangesForPage(pageNumber);
      const loadedSegments: PageSegment[] = [];

      try {
        for (const [surahNumber, fromVerse, toVerse] of ranges) {
          const surah = await loadSurah(surahNumber);
          if (!surah) continue;
          const verses = surah.verses.filter(v => v.number >= fromVerse && v.number <= toVerse);
          loadedSegments.push({
            surahNumber,
            isSurahStart: fromVerse === 1,
            verses,
          });
        }
      } catch (error) {
        // Missing or broken data: show what loaded instead of the loader forever
        console.error('Error loading page verses:', error);
      }

      clearTimeout(loader);
      if (!cancelled) {
        setSegments(loadedSegments);
        setLoading(false);
      }
    };

    void loadPage();
    return () => {
      cancelled = true;
    };
  }, [pageNumber, updatePageUrl, isDataAvailable]);

  // Reading for a personal hatim: a page counts once turned past, or after a minute on it
  const hatimId = route.params.hatimId;
  const previousPageRef = useRef(pageNumber);
  useEffect(() => {
    // Nothing to read, nothing to count
    if (!hatimId || !isDataAvailable) return;
    const previous = previousPageRef.current;
    previousPageRef.current = pageNumber;
    if (pageNumber === previous + 1) void markPersonalHatimPage(hatimId, previous);
    const timer = setTimeout(() => markPersonalHatimPage(hatimId, pageNumber), HATIM_PAGE_READ_MS);
    return () => clearTimeout(timer);
  }, [hatimId, pageNumber, isDataAvailable]);

  const goToPage = (target: number) => {
    const clamped = Math.min(Math.max(target, 1), TOTAL_MUSHAF_PAGES);
    setPageNumber(clamped);
  };

  // Swiping turns pages like the pager's chevrons: to the right goes on to the next page, as a mushaf turns
  // In the one-verse view the same swipe turns verses
  const pageSwipe = usePageSwipe({
    canNext: focusMode ? hasStep(1) : pageNumber < TOTAL_MUSHAF_PAGES,
    canPrevious: focusMode ? hasStep(-1) : pageNumber > 1,
    onNext: () => (focusMode ? stepVerse(1) : goToPage(pageNumber + 1)),
    onPrevious: () => (focusMode ? stepVerse(-1) : goToPage(pageNumber - 1)),
  });

  const subtitle = segments.length > 0
    ? segments.map(seg => getSurahNameByNumber(t, seg.surahNumber)).join(' • ')
    : undefined;

  const fontSize = settings.quranPageFontSize;
  // The one-verse view always shows a translation: the one chosen for the page, else the favorite
  const focusTranslation = settings.quranPageTranslation && settings.quranPageTranslation !== WORD_BY_WORD_TRANSLATION_ID
    ? settings.quranPageTranslation
    : favoriteTranslation;
  const decreaseFontSize = () => updateSettings({ quranPageFontSize: Math.max(MIN_FONT_SIZE, fontSize - FONT_SIZE_STEP) });
  const increaseFontSize = () => updateSettings({ quranPageFontSize: Math.min(MAX_FONT_SIZE, fontSize + FONT_SIZE_STEP) });

  if (!isDataAvailable) return <QuranDataRequired navigation={navigation} />;

  return (
    <SafeAreaView edges={['left', 'right']} style={common.container}>
      <AppHeader
        title={subtitle}
        onTitlePress={() => { setSelectedVerse(null); setJumpVisible(true); }}
        titleAccessibilityLabel={`${subtitle ?? ''}. ${t('quranPageScreen.goToSurah')}`}
        showBackButton
        onBackPress={() => navigation.goBack()}
        showHomeButton
        onHomePress={() => navigation.navigate('Main')}
        fontSizeToggle={
          <FontSizeToggle
            onDecrease={decreaseFontSize}
            onIncrease={increaseFontSize}
            disabledDecrease={fontSize <= MIN_FONT_SIZE}
            disabledIncrease={fontSize >= MAX_FONT_SIZE}
            labels={{
              decrease: t('quranPageScreen.decreaseFontSize'),
              increase: t('quranPageScreen.increaseFontSize'),
            }}
          />
        }
      />

      <Animated.View
        {...pageSwipe.panHandlers}
        style={[styles.swipeArea, { transform: [{ translateX: pageSwipe.translateX }] }]}
      >
        {loading ? (
          <LoadingView text={t('quranPageScreen.loading')} />
        ) : focusMode && focusVerse ? (
          <FocusVerseView
            verse={focusVerse}
            reference={`${getSurahNameByNumber(t, focusVerse.surahNumber)} · ${focusVerse.number}`}
            translation={
              (focusTranslation && focusVerse.allTranslations?.[focusTranslation]) || focusVerse.translation
            }
            fontSize={fontSize}
            verseNumberStyle={settings.verseNumberStyle}
            onPress={() => selectVerse(focusVerse)}
            onPressBlank={selectedVerse ? () => setSelectedVerse(null) : undefined}
            playing={isPlayingVerse(focusVerse) && audioState.isPlaying}
          />
        ) : (
          <ScrollView
            // A new one per page, so each opens at its top
            key={pageVerses[0]?.id}
            ref={pageScrollRef}
            onScroll={event => { scrollOffset.current = event.nativeEvent.contentOffset.y; }}
            scrollEventThrottle={16}
            style={styles.pageScroll}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
          >
            {/* Taps the verses don't take close the verse's actions */}
            <Pressable style={styles.pageBlank} onPress={() => setSelectedVerse(null)} disabled={!selectedVerse} accessible={false} focusable={false}>
              <View style={styles.pageColumn}>
                {segments.map(segment => (
                  <View key={segment.surahNumber}>
                    {segment.isSurahStart && (
                      <SurahBand surahNumber={segment.surahNumber} />
                    )}
                    {settings.quranPageTranslation === NO_TRANSLATION_ID ? (
                      // Mushaf mode: verses flow together in one continuous, justified paragraph.
                      <ArabicText
                        style={[
                          styles.pageArabicText,
                          { fontSize, lineHeight: fontSize * 2.2 },
                        ]}
                      >
                        {segment.verses.map(verse => (
                          <React.Fragment key={verse.number}>
                            <Text
                              style={isSelected(verse) ? styles.selectedVerse : isPlayingVerse(verse) && styles.playingVerse}
                              onPress={event => selectVerse(verse, event)}
                              {...verseMenu.bind(verse)}
                            >
                              <TajweedVerseText verse={verse} />
                              {'\u00A0'}
                              <Text style={[styles.verseNumberMark, { fontSize: Math.max(14, fontSize * 0.6) }]}>
                                {`\ufd3f${formatVerseNumber(verse.number, settings.verseNumberStyle)}\ufd3e`}
                              </Text>
                            </Text>
                            {' '}
                          </React.Fragment>
                        ))}
                      </ArabicText>
                    ) : (
                      // Translation mode: verses still share lines like a normal wrapping paragraph
                      // (via flex-wrap), but each verse is its own column so its translation renders
                      // directly underneath it, naturally spanning about the same width as the verse.
                      <View style={styles.versesRow}>
                        {segment.verses.map(verse => (
                          <View key={verse.number} style={[styles.verseColumn, isSelected(verse) ? styles.selectedVerse : isPlayingVerse(verse) && styles.playingVerse]} {...verseMenu.bind(verse)}>
                            <ArabicText
                              style={[
                                styles.verseColumnArabicText,
                                { fontSize, lineHeight: fontSize * 2.2 },
                              ]}
                              onPress={event => selectVerse(verse, event)}
                            >
                              <TajweedVerseText verse={verse} />
                              {'\u00A0'}
                              <Text style={[styles.verseNumberMark, { fontSize: Math.max(14, fontSize * 0.6) }]}>
                                {`\ufd3f${formatVerseNumber(verse.number, settings.verseNumberStyle)}\ufd3e`}
                              </Text>
                            </ArabicText>

                            {settings.quranPageTranslation === WORD_BY_WORD_TRANSLATION_ID ? (
                              <View style={styles.wordByWordGrid}>
                                {getWordSegments(verse).map((word, idx) => (
                                  <TouchableOpacity
                                    key={idx}
                                    style={[common.wordItem, settings.showWordRoots && !!word.root && common.wordItemWithRoot]}
                                    disabled={!settings.showWordRoots || !word.root}
                                    onPress={() => setSelectedWord(word)}
                                  >
                                    <ArabicText style={common.wordArabic} singleWord>{word.arabic}</ArabicText>
                                    <Text style={[common.wordTranslation, styles.translationFont]}>{word.translation}</Text>
                                  </TouchableOpacity>
                                ))}
                              </View>
                            ) : (
                              <Text onPress={event => selectVerse(verse, event)} style={[styles.verseColumnTranslationText, { fontSize: Math.max(14, fontSize * 0.65) }]}>
                                {verse.allTranslations?.[settings.quranPageTranslation] || verse.translation}
                              </Text>
                            )}
                          </View>
                        ))}
                      </View>
                    )}
                  </View>
                ))}
              </View>
            </Pressable>
          </ScrollView>
        )}
      </Animated.View>

      <View ref={guideTarget('quran-page-bar')} collapsable={false}>
        {selectedVerse ? (
          <VerseActionBar
            key={selectedVerse.id}
            verse={selectedVerse}
            playing={isPlayingVerse(selectedVerse) && audioState.isPlaying}
            onPlay={() => {
              void playOrStop(selectedVerse);
              setSelectedVerse(null);
            }}
            onClose={() => setSelectedVerse(null)}
            navigation={navigation}
            onLayout={clearActionBar}
          />
        ) : (
          <MushafPager
            jump={{ visible: jumpVisible, onChange: setJumpVisible }}
            position={pageNumber}
            onGoTo={goToPage}
            play={{
              playing: pagePlaying,
              loading: isReadingThisPage && audioState.isLoading,
              onPress: handlePagePlay,
              onOpenOptions: () => setAudioOptionsVisible(true),
              progressVerseIds: isReadingThisPage && playing ? pageVerseIds : null,
              readingElsewhere: playing && !isReadingThisPage ? readingPage : null,
            }}
            translationLabel={selectedTranslationLabel}
            translationActive={settings.quranPageTranslation !== NO_TRANSLATION_ID}
            onOpenTranslation={() => setTranslationModalVisible(true)}
            focus={{ active: focusMode, onToggle: () => setFocusMode(on => !on), onStep: stepVerse, canStep: hasStep }}
          />
        )}
      </View>

      <AudioOptionsSheet
        visible={audioOptionsVisible}
        onClose={() => setAudioOptionsVisible(false)}
        pageModes={readWholePages}
        pageNumber={pageNumber}
        firstVerse={focusMode ? focusVerse : pageVerses[0]}
      />

      {verseMenu.element}

      <WordRootModal
        word={selectedWord}
        onClose={() => setSelectedWord(null)}
        onSearchRoot={(root) => navigation.navigate('RootVerses', { root })}
      />

      <TranslationPickerModal
        visible={translationModalVisible}
        title={t('quranPageScreen.chooseTranslation')}
        options={translationOptions}
        selectedId={settings.quranPageTranslation}
        onSelect={(id) => updateSettings({ quranPageTranslation: id })}
        onClose={() => setTranslationModalVisible(false)}
      />
    </SafeAreaView>
  );
};
