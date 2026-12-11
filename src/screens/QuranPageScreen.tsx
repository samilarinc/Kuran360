import { useUserData } from '@/contexts/UserDataContext';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, TextInput, ActivityIndicator } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Pause, Play } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { FontSizeToggle } from '@msarinc/ui';
import { ArabicText } from '@/components/ArabicText';
import { AppHeader } from '@/components/AppHeader';
import { LoadingView } from '@/components/LoadingView';
import { TranslationPickerModal, TranslationPickerOption } from '@/components/TranslationPickerModal';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { Verse as VerseType, WordTranslation } from '@/types';
import { loadSurah } from '@/data/quranData';
import { getJuzForPage, getJuzStartPage, getPageForVerse, getVerseRangesForPage, TOTAL_JUZ, TOTAL_MUSHAF_PAGES } from '@/data/pageMapping';
import { hasContinuousPageAudio } from '@/constants/reciters';
import { SelectBox, SelectBoxOption } from '@/components/SelectBox';
import { getSurahNameByNumber } from '@/utils/surahName';
import { formatVerseNumber } from '@/utils/numerals';
import { getWordSegments } from '@/utils/arabicText';
import { TajweedVerseText } from '@/components/TajweedText';
import { WordRootModal } from '@/components/WordRootModal';
import { markPersonalHatimPage } from '@/services/personalHatim';
import { createStyles } from './QuranPageScreen.styles';

/** Time on a page after which it counts as read for a personal hatim (the last page has no next to turn to) */
const HATIM_PAGE_READ_MS = 60_000;

const MIN_FONT_SIZE = 18;
const MAX_FONT_SIZE = 44;
const FONT_SIZE_STEP = 2;

const NO_TRANSLATION_ID = '';
const WORD_BY_WORD_TRANSLATION_ID = '__word_by_word__';

interface PageSegment {
  surahNumber: number;
  surahArabicName: string;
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
  const [pageInput, setPageInput] = useState(String(pageNumber));
  const [translationModalVisible, setTranslationModalVisible] = useState(false);
  const { theme, common } = useTheme();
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

  // Tapping a verse reads on from it (or stops it while it plays): from its place in the page recording with
  // continuous reading, otherwise verse by verse, autoplay then running through the verse's whole surah, not just
  // this page, so the recitation carries on across pages.
  const handleVersePress = async (verse: VerseType) => {
    if (isPlayingVerse(verse) && audioState.isPlaying) {
      stop();
      return;
    }
    const surah = await loadSurah(verse.surahNumber);
    if (surah) setVersesForAutoplay(surah.verses);
    playFromVerse(verse);
  };

  // The pager's play button: pauses or resumes the reading of this page, otherwise reads the page (its recording,
  // or verse by verse from its first verse)
  const handlePagePlay = () => {
    // A page recording plays while verse by verse was chosen (or the other way round): start over the chosen way.
    // A surah without timings is read verse by verse even when continuous reading is chosen.
    const sameMode = !!playingPage === readWholePages || (!playingPage && !!reciter?.surahAudio && !reciter.pageAudioFolder);
    if (isReadingThisPage && sameMode) {
      togglePlayPause();
    } else if (readWholePages) {
      playPage(pageNumber);
    } else if (segments[0]?.verses[0]) {
      handleVersePress(segments[0].verses[0]);
    }
  };
  const pagePlaying = isReadingThisPage && audioState.isPlaying;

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

  useEffect(() => {
    let cancelled = false;

    const loadPage = async () => {
      setLoading(true);
      setPageInput(String(pageNumber));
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
            surahArabicName: surah.arabicName,
            isSurahStart: fromVerse === 1,
            verses,
          });
        }
      } catch (error) {
        // Missing or broken data: show what loaded instead of the loader forever
        console.error('Error loading page verses:', error);
      }

      if (!cancelled) {
        setSegments(loadedSegments);
        setLoading(false);
      }
    };

    loadPage();
    return () => {
      cancelled = true;
    };
  }, [pageNumber, updatePageUrl]);

  // Reading for a personal hatim: a page counts once turned past, or after a minute on it
  const hatimId = route.params.hatimId;
  const previousPageRef = useRef(pageNumber);
  useEffect(() => {
    if (!hatimId) return;
    const previous = previousPageRef.current;
    previousPageRef.current = pageNumber;
    if (pageNumber === previous + 1) markPersonalHatimPage(hatimId, previous);
    const timer = setTimeout(() => markPersonalHatimPage(hatimId, pageNumber), HATIM_PAGE_READ_MS);
    return () => clearTimeout(timer);
  }, [hatimId, pageNumber]);

  const goToPage = (target: number) => {
    const clamped = Math.min(Math.max(target, 1), TOTAL_MUSHAF_PAGES);
    setPageNumber(clamped);
  };

  const juzOptions: SelectBoxOption<string>[] = useMemo(
    () => Array.from({ length: TOTAL_JUZ }, (_, i) => ({ value: String(i + 1), label: t('quranPageScreen.juz', { number: i + 1 }) })),
    [t],
  );

  const handlePageInputSubmit = () => {
    const parsed = parseInt(pageInput, 10);
    if (!Number.isNaN(parsed)) {
      goToPage(parsed);
    } else {
      setPageInput(String(pageNumber));
    }
  };

  const subtitle = segments.length > 0
    ? segments.map(seg => getSurahNameByNumber(t, seg.surahNumber)).join(' • ')
    : undefined;

  const fontSize = settings.quranPageFontSize;
  const decreaseFontSize = () => updateSettings({ quranPageFontSize: Math.max(MIN_FONT_SIZE, fontSize - FONT_SIZE_STEP) });
  const increaseFontSize = () => updateSettings({ quranPageFontSize: Math.min(MAX_FONT_SIZE, fontSize + FONT_SIZE_STEP) });

  return (
    <SafeAreaView edges={['left', 'right']} style={common.container}>
      <AppHeader
        showReciter
        title={subtitle}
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

      {loading ? (
        <LoadingView text={t('quranPageScreen.loading')} />
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.pageColumn}>
            {segments.map(segment => (
              <View key={segment.surahNumber}>
                {segment.isSurahStart && (
                  <View style={styles.surahHeader}>
                    <ArabicText style={styles.surahHeaderArabic}>{segment.surahArabicName}</ArabicText>
                    <Text style={styles.surahHeaderName}>
                      {getSurahNameByNumber(t, segment.surahNumber)}
                    </Text>
                  </View>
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
                          style={isPlayingVerse(verse) && styles.playingVerse}
                          onPress={() => handleVersePress(verse)}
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
                      <View key={verse.number} style={[styles.verseColumn, isPlayingVerse(verse) && styles.playingVerse]}>
                        <ArabicText
                          style={[
                            styles.verseColumnArabicText,
                            { fontSize, lineHeight: fontSize * 2.2 },
                          ]}
                          onPress={() => handleVersePress(verse)}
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
                                <ArabicText style={common.wordArabic}>{word.arabic}</ArabicText>
                                <Text style={[common.wordTranslation, styles.translationFont]}>{word.translation}</Text>
                              </TouchableOpacity>
                            ))}
                          </View>
                        ) : (
                          <Text style={[styles.verseColumnTranslationText, { fontSize: Math.max(14, fontSize * 0.65) }]}>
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
        </ScrollView>
      )}

      <View style={styles.pagerBar}>
        <TouchableOpacity
          style={[styles.pagerButton, pageNumber <= 1 && common.disabled]}
          disabled={pageNumber <= 1}
          onPress={() => goToPage(pageNumber - 1)}
        >
          <Text style={common.textStrong}>{t('quranPageScreen.previousPage')}</Text>
        </TouchableOpacity>

        <View style={[common.row, common.gapSm]}>
          <TouchableOpacity
            style={styles.playButton}
            onPress={handlePagePlay}
            accessibilityLabel={t(pagePlaying ? 'quranPageScreen.pause' : 'quranPageScreen.playPage')}
          >
            {isReadingThisPage && audioState.isLoading ? (
              <ActivityIndicator size="small" color={theme.headerText} />
            ) : pagePlaying ? (
              <Pause size={18} color={theme.headerText} fill={theme.headerText} />
            ) : (
              <Play size={18} color={theme.headerText} fill={theme.headerText} />
            )}
          </TouchableOpacity>
        <TextInput
          style={styles.pageInput}
          value={pageInput}
          onChangeText={setPageInput}
          onSubmitEditing={handlePageInputSubmit}
          onBlur={handlePageInputSubmit}
          keyboardType="number-pad"
          placeholder={`1-${TOTAL_MUSHAF_PAGES}`}
          placeholderTextColor={theme.textSecondary}
        />
        </View>

        <TouchableOpacity
          style={[styles.pagerButton, pageNumber >= TOTAL_MUSHAF_PAGES && common.disabled]}
          disabled={pageNumber >= TOTAL_MUSHAF_PAGES}
          onPress={() => goToPage(pageNumber + 1)}
        >
          <Text style={common.textStrong}>{t('quranPageScreen.nextPage')}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.mealBar}>
        <SelectBox
          style={styles.juzPicker}
          options={juzOptions}
          value={String(getJuzForPage(pageNumber))}
          onChange={juz => goToPage(getJuzStartPage(Number(juz)))}
        />
        <TouchableOpacity
          style={[styles.mealButton, common.flex1]}
          onPress={() => setTranslationModalVisible(true)}
        >
          <Text style={common.textStrong} numberOfLines={1}>
            {t('quranPageScreen.translationLabel', { translation: selectedTranslationLabel })}
          </Text>
        </TouchableOpacity>
      </View>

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
