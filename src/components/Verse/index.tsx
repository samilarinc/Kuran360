import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Platform,
  LayoutChangeEvent,
} from 'react-native';
import { Bookmark, Play, Square, BookOpenText, Ellipsis, NotebookPen } from 'lucide-react-native';
import { Verse as VerseType, WordTranslation } from '@/types';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useVerseActions } from '@/hooks/useVerseActions';
import { getFontOption, getArabicFontFamily, withArabicMarkRoom } from '@/constants/fonts';
import { useActiveWord } from '@/hooks/useActiveWordIndex';
import { RecitedBackdrop, SpokenWordMarker, useHiddenWordStyle } from '../SpokenWordMarker';
import { ArabicText } from '../ArabicText';
import { WordRootModal } from '../WordRootModal';
import { VerseActionsSheet } from '../VerseActionsSheet';
import { useVerseContextMenu } from '../VerseContextMenu';
import { NoteSheet } from '../NoteSheet';
import { VerseNote } from '../VerseNote';
import { TajweedRuns, useTajweedRuns } from '../TajweedText';
import { useTranslation } from 'react-i18next';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { formatVerseNumber } from '@/utils/numerals';
import { formatRoot, getWordSegments } from '@/utils/arabicText';
import { hasStackedStopSigns } from '@/utils/stopSigns';
import { WORD_END, wordEndStyle } from '@/utils/wordEndRoom';
import { markWordCardTap, registerOpenWordCard, unregisterWordCard } from '@/utils/wordCard';
import { createStyles } from './index.styles';
import type { CommonStyles } from '@/theme/common.styles';
import { screenLinkProps } from '@/navigation/webLinks';
import { guideTarget } from '@/services/guide';


// Mouse/trackpad that can hover. Touch screens (phones on web, native) open the card with a tap instead.
const CAN_HOVER =
  Platform.OS === 'web' && typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;

// Inline word translations in the main Arabic line: hover on desktop web, tap on touch screens
const InlineArabicWithHover: React.FC<{
  verse: VerseType;
  inlineWordTranslations: boolean;
  surahFontSize: number;
  arabicFontFamily: string;
  common: CommonStyles;
  styles: ReturnType<typeof createStyles>;
  onWordPress: (word: WordTranslation) => void;
  guided: boolean;
}> = ({ verse, inlineWordTranslations, surahFontSize, arabicFontFamily, common, styles, onWordPress, guided }) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  // Height of the open card, so it sits right above its word. A percentage offset lands far off on Android.
  const [cardHeight, setCardHeight] = useState(0);
  // Width of the space between words, measured once; the recited-word bands extend half of it on each side
  const [spaceWidth, setSpaceWidth] = useState(0);
  // Word being recited (null when the verse isn't playing or the reciter has no word timings)
  const activeWord = useActiveWord(verse);
  const { settings } = useSettings();
  const showRoots = settings.showWordRoots;
  const hiddenWordStyle = useHiddenWordStyle();
  // Hover/tap translations need the word-by-word layout. It is also used when they are off, so the line
  // spacing is the same whether or not the verse plays (the recited word's marker needs the room under it).
  // In that case it mimics a plain paragraph: no word padding and a real Arabic space.
  const hasHoverWords = inlineWordTranslations && verse.wordTranslations.length > 0;
  const arabicLineStyle = { fontFamily: arabicFontFamily, fontSize: surahFontSize, lineHeight: surahFontSize * 2 };
  const wordStyleFor = (stackedSigns: boolean) =>
    withArabicMarkRoom([common.arabicText, arabicLineStyle, hasHoverWords && styles.inlineArabicWord, wordEndStyle(surahFontSize)], getFontOption(settings.arabicFont), stackedSigns);
  const plainWordStyle = wordStyleFor(false);
  const stackedWordStyle = wordStyleFor(true);

  // Source text has no spaces; each segment is one listed word plus any particle folded into its translation
  const segments = getWordSegments(verse);
  // Colored tajweed per word; a hovered word and the recited ones keep their highlight color instead
  const tajweedRuns = useTajweedRuns(verse, segments.map(segment => segment.arabic));

  // Touch: an open card closes on a tap anywhere else, or when another verse opens one
  const closeCard = useCallback(() => setHoveredIndex(null), []);
  const cardOpen = !CAN_HOVER && hoveredIndex !== null;
  useEffect(() => {
    if (!cardOpen) return;
    registerOpenWordCard(closeCard);
    return () => unregisterWordCard(closeCard);
  }, [cardOpen, closeCard]);

  // Hover: a click opens the root directly. Touch: the first tap shows the card, a second tap on the same word
  // opens the root (or closes the card when there is no root); the card's root chip also opens it.
  const handleWordPress = (segment: WordTranslation, idx: number) => {
    markWordCardTap();
    const canOpenRoot = showRoots && !!segment.root;
    if (CAN_HOVER || hoveredIndex === idx) {
      if (canOpenRoot) onWordPress(segment);
      if (!CAN_HOVER) setHoveredIndex(null);
      return;
    }
    setHoveredIndex(segment.translation ? idx : null);
  };

  return (
    <View style={styles.inlineArabicRow}>
      {segments.map((segment, idx) => {
        const tr = segment.translation;
        const isHover = hasHoverWords && hoveredIndex === idx && !!tr;
        const wordStyle = hasStackedStopSigns(segment.arabic) ? stackedWordStyle : plainWordStyle;
        return (
          <View
            key={idx}
            ref={guided && idx === 0 && hasHoverWords ? guideTarget('verse-word') : undefined}
            collapsable={guided ? false : undefined}
            // Raised while its card is open, so the card draws over the words after it
            style={[styles.inlineArabicWordWrap, isHover && styles.inlineArabicWordWrapActive]}
            // @ts-ignore web-only hover handlers: on the wrapper, so the pointer can move from the word onto its card
            onMouseEnter={CAN_HOVER ? () => setHoveredIndex(idx) : undefined}
            // @ts-ignore
            onMouseLeave={CAN_HOVER ? () => setHoveredIndex(null) : undefined}
          >
            <View style={styles.spokenWordBox}>
              {activeWord && idx < activeWord.index && <RecitedBackdrop padX={spaceWidth / 2} />}
              <Text
                style={[wordStyle, isHover && styles.inlineArabicWordHover, activeWord && idx < activeWord.index && styles.recitedWord, activeWord?.index === idx && hiddenWordStyle]}
                onPress={hasHoverWords && (!CAN_HOVER || (showRoots && segment.root)) ? () => handleWordPress(segment, idx) : undefined}
              >
                {tajweedRuns
                  ? <TajweedRuns runs={tajweedRuns[idx]} plain={isHover || !!(activeWord && idx <= activeWord.index)} />
                  : segment.arabic}
                {WORD_END}
              </Text>
              {activeWord?.index === idx && (
                <SpokenWordMarker
                  word={segment.arabic}
                  textStyle={wordStyle}
                  elapsedMs={activeWord.elapsedMs}
                  durationMs={activeWord.durationMs}
                  isPlaying={activeWord.isPlaying}
                  playbackRate={settings.playbackRate}
                  padX={spaceWidth / 2}
                />
              )}
              {isHover && (
                <View
                  style={[styles.hoverCardWrap, { top: -cardHeight, opacity: cardHeight ? 1 : 0 }]}
                  pointerEvents="box-none"
                  onLayout={(e: LayoutChangeEvent) => setCardHeight(e.nativeEvent.layout.height)}
                >
                  <View style={styles.hoverCardBridge}>
                    <View style={styles.hoverCard}>
                      <Text style={styles.hoverCardText}>{tr}</Text>
                      {showRoots && !!segment.root && (
                        <TouchableOpacity style={styles.hoverCardRootChip} onPress={() => { markWordCardTap(); onWordPress(segment); if (!CAN_HOVER) setHoveredIndex(null); }}>
                          <ArabicText style={styles.hoverCardRoot} singleWord>{formatRoot(segment.root)}</ArabicText>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                </View>
              )}
            </View>
            {/* Space between words, preserved visually on web */}
            {idx < segments.length - 1 && (
              <Text
                style={!hasHoverWords && arabicLineStyle}
                onLayout={idx === 0 ? (e: LayoutChangeEvent) => setSpaceWidth(e.nativeEvent.layout.width) : undefined}
              > </Text>
            )}
          </View>
        );
      })}
    </View>
  );
};

interface VerseProps {
  verse: VerseType;
  isPlaying: boolean;
  onPlayPress: (verse: VerseType) => void;
  surahVerseCount?: number; // the repeat sheet's last selectable verse
  showBookmarkButton?: boolean;
  showMemorization?: boolean;
  navigation?: any; // Navigation prop for going to the all translations and tafsir screens
  /** Replaces the verse number in its badge, e.g. with the surah name where the surah isn't otherwise visible */
  label?: string;
  /** false hides the bookmark, translations and tafsir buttons; the play button stays */
  showActions?: boolean;
  /** Shows or hides the transliteration whatever the setting says */
  showTransliteration?: boolean;
  /** false leaves out the translations and the word translation boxes */
  showTranslations?: boolean;
  /** The verse the reading tour points its controls out on (services/guide) */
  guided?: boolean;
  /** Translation-only reading: just the translations, sized with the surah font size; no Arabic, transliteration, word boxes or memorization */
}

/** Memoized: in a long surah only the card whose own props change is drawn again */
export const Verse: React.FC<VerseProps> = React.memo(({ verse, isPlaying, onPlayPress, surahVerseCount, showBookmarkButton = false, showMemorization = true, navigation, label, showActions = true, showTransliteration, showTranslations = true, guided = false }) => {
  const { settings } = useSettings();
  const { theme, common } = useTheme();
  const { t } = useTranslation();
  const { goToRoot } = useNavigationHelpers();
  const arabicFontOption = getFontOption(settings.arabicFont);
  const styles = useThemedStyles(createStyles);
  // Matches common.arabicText's fontWeight: '600' below
  const arabicFontFamily = getArabicFontFamily(arabicFontOption, true);
  const canSave = showActions && showBookmarkButton;
  // My Verses, repeat and all translations sit behind the "more" button
  const [moreOpen, setMoreOpen] = useState(false);
  const { saved, inRepeat, more: allActions } = useVerseActions({
    verse,
    canSave,
    showMemorization,
    navigation: showActions ? navigation : undefined,
    surahVerseCount,
  });
  // The note has a button of its own in the header
  const moreActions = allActions.filter(action => action.key !== 'note');
  const [selectedWord, setSelectedWord] = useState<WordTranslation | null>(null);
  // Web: a right click on the verse offers the same actions at the pointer
  const verseMenu = useVerseContextMenu({
    onPlay: onPlayPress,
    isPlaying: () => isPlaying,
    navigation: showActions ? navigation : undefined,
    canSave,
    showMemorization,
    surahVerseCount,
  });

  const renderTranslations = () => {
    if (!verse.allTranslations) return null;

    // Favori meal'i ilk sıraya getir, sonra diğerleri
    const orderedTranslations = [...settings.selectedTranslations].sort((a, b) => {
      if (a === settings.favoriteTranslation) return -1;
      if (b === settings.favoriteTranslation) return 1;
      return 0;
    });

    return orderedTranslations.map((translationName) => {
      const translationText = verse.allTranslations![translationName];
      if (!translationText) return null;

      const isFavorite = translationName === settings.favoriteTranslation;

      return (
        <View key={translationName} style={[
          styles.translationContainer,
          isFavorite && styles.favoriteTranslationContainer
        ]}>
          <Text style={[
            styles.translationTitle,
            isFavorite && styles.favoriteTranslationTitle
          ]}>
            {translationName}
          </Text>
          <Text style={[
            styles.translationText,
            isFavorite && styles.favoriteTranslationTextStyle,
          ]}>
            {translationText}
          </Text>
        </View>
      );
    });
  };

  const renderWordTranslations = () => {
    if (!settings.showWordTranslations || !verse.wordTranslations.length) return null;

    return (
      <View style={styles.wordTranslationsContainer}>
        <Text style={styles.sectionTitle}>{t('verse.wordTranslations')}</Text>
        <View style={styles.wordTranslationsGrid}>
          {getWordSegments(verse).map((word, index) => (
            <TouchableOpacity
              key={index}
              style={[common.wordItem, settings.showWordRoots && !!word.root && common.wordItemWithRoot]}
              disabled={!settings.showWordRoots || !word.root}
              onPress={() => setSelectedWord(word)}
            >
              <ArabicText style={common.wordArabic} singleWord>{word.arabic}</ArabicText>
              <Text style={common.wordTranslation}>{word.translation}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container} {...verseMenu.bind(verse)}>
      {verseMenu.element}
      <View style={[common.rowBetween, common.mbMd]}>
        <View style={[styles.verseNumber, label ? styles.verseNumberWithLabel : null]}>
          <Text style={styles.verseNumberText} numberOfLines={1}>
            {label ?? formatVerseNumber(verse.number, settings.verseNumberStyle)}
          </Text>
        </View>
        <View style={common.rowGap}>
          {canSave && (
            <TouchableOpacity
              style={styles.iconButton}
              onPress={saved.toggleBookmark}
              accessibilityRole="button"
              accessibilityLabel={t(saved.bookmarked ? 'bookmarks.unsave' : 'bookmarks.save')}
              accessibilityState={{ selected: saved.bookmarked }}
            >
              <Bookmark
                size={18}
                color={saved.bookmarked ? theme.accent : theme.iconPrimary}
                fill={saved.bookmarked ? theme.accent : 'transparent'}
              />
            </TouchableOpacity>
          )}
          {showActions && navigation && (
            <TouchableOpacity
              ref={guided ? guideTarget('verse-tafsir') : undefined}
              style={styles.iconButton}
              onPress={() => navigation.navigate('Tafsir', { surahNumber: verse.surahNumber, verseNumber: verse.number })}
              accessibilityRole="button"
              accessibilityLabel={t('tafsir.open')}
              {...screenLinkProps}
            >
              <BookOpenText size={17} color={theme.iconPrimary} />
            </TouchableOpacity>
          )}
          {canSave && (
            <TouchableOpacity
              style={styles.iconButton}
              onPress={saved.openNote}
              accessibilityRole="button"
              accessibilityLabel={t(saved.note ? 'noteSheet.editLabel' : 'noteSheet.addLabel')}
            >
              <NotebookPen size={17} color={saved.note ? theme.accent : theme.iconPrimary} />
            </TouchableOpacity>
          )}
          {moreActions.length > 0 && (
            <TouchableOpacity
              ref={guided ? guideTarget('verse-more') : undefined}
              style={styles.iconButton}
              onPress={() => setMoreOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={t('verseActions.more')}
            >
              <Ellipsis size={18} color={inRepeat ? theme.accent : theme.iconPrimary} />
            </TouchableOpacity>
          )}
          <TouchableOpacity
            ref={guided ? guideTarget('verse-play') : undefined}
            style={[
              styles.playButton,
              isPlaying && styles.playButtonActive
            ]}
            onPress={() => onPlayPress(verse)}
            accessibilityRole="button"
            accessibilityLabel={t(isPlaying ? 'audioBar.stop' : 'audioBar.play')}
          >
            {isPlaying ? (
              <Square size={20} color={theme.headerText} fill={theme.headerText} />
            ) : (
              <Play size={22} color={theme.headerText} fill={theme.headerText} />
            )}
          </TouchableOpacity>
        </View>
      </View>

      <View style={common.gapMd}>
        {<InlineArabicWithHover
          verse={verse}
          inlineWordTranslations={settings.inlineWordTranslations}
          surahFontSize={settings.surahFontSize}
          arabicFontFamily={arabicFontFamily}
          common={common}
          styles={styles}
          onWordPress={setSelectedWord}
          guided={guided}
        />}

        {(showTransliteration ?? settings.showTransliteration) && !!verse.transliteration && (
          <Text style={styles.transliterationText}>{verse.transliteration}</Text>
        )}

        {showTranslations && (
          <View style={common.gapSm}>
            {renderTranslations()}
          </View>
        )}

        {canSave && !!saved.note && <VerseNote note={saved.note} onPress={saved.openNote} />}
        {moreOpen && (
          <VerseActionsSheet visible title={saved.reference} actions={moreActions} onClose={() => setMoreOpen(false)} />
        )}
        {saved.noteOpen && (
          <NoteSheet
            visible
            title={saved.reference}
            initialNote={saved.note}
            onSave={saved.saveNote}
            onDelete={saved.deleteNote}
            onClose={saved.closeNote}
          />
        )}

        {showTranslations && renderWordTranslations()}
        {/* Outside renderWordTranslations: the hover-translation line opens it too, with the word boxes off */}
        <WordRootModal word={selectedWord} onClose={() => setSelectedWord(null)} onSearchRoot={goToRoot} />

      </View>
    </View>
  );
});
Verse.displayName = 'Verse';
