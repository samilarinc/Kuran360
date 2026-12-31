import React, { useState } from 'react';
import { View, Text, TouchableOpacity, TextInput, ActivityIndicator, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, ChevronRight, Headphones, Languages, Maximize2, Minimize2, Pause, Play, SlidersHorizontal, Square, Volume2 } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { ScrollView } from '@/components/Scrollable';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { getJuzForPage, getJuzStartPage, getPageForVerse, getVerseRangesForPage, TOTAL_JUZ, TOTAL_MUSHAF_PAGES } from '@/data/pageMapping';
import { getSurahNameByNumber } from '@/utils/surahName';
import { SPACING } from '@/theme';
import { createStyles, SURAH_ROW_HEIGHT } from './index.styles';
import { PageProgressLine } from './PageProgressLine';
import { RuledChoice } from '@/components/RuledChoice';
import { SlidingModal } from '@/components/SlidingModal';

// From this window width the translation button names the chosen translation beside its icon
const WIDE_BREAKPOINT = 600;
// Below this width the row drops its side padding, so the audio options and play buttons fit beside the turns
const NARROW_BREAKPOINT = 400;
const TOTAL_SURAHS = 114;
const JUZ_NUMBERS = Array.from({ length: TOTAL_JUZ }, (_, i) => i + 1);
const SURAH_NUMBERS = Array.from({ length: TOTAL_SURAHS }, (_, i) => i + 1);
// The reading-elsewhere status is a short line; its touch area reaches down to the row's foot
const ELSEWHERE_HIT_SLOP = { top: 4, bottom: 12, left: 16, right: 16 };

type JumpBy = 'surah' | 'juz';

/** What the pager turns through: mushaf pages, or whole surahs */
export type PagerUnit = 'page' | 'surah';

interface MushafPagerProps {
    /** The page, or the surah when the unit is 'surah' */
    position: number;
    onGoTo: (position: number) => void;
    unit?: PagerUnit;
    /**
     * 'mushaf': the next page sits on the left, as a mushaf turns. 'book': the next one sits on the right, for text
     * read left to right (the translation reader).
     */
    direction?: 'mushaf' | 'book';
    /** The recitation of what is on screen, on the outer right; left out where there is nothing to recite */
    play?: {
        playing: boolean;
        loading: boolean;
        onPress: () => void;
        /** For reading other than the page recitation: the button's labels, and while playing it stops (square) instead of pausing */
        labels?: { play: string; stop: string };
        /** The audio options sheet: a headphones button beside play, and a long press on play */
        onOpenOptions?: () => void;
        /** While this page is read: its verse ids in order, and the hairline above becomes its reading progress */
        progressVerseIds?: string[] | null;
        /** Another page being read: its number replaces the juz under the folio, tapping it goes there */
        readingElsewhere?: number | null;
    };
    translationLabel: string;
    translationActive: boolean;
    onOpenTranslation: () => void;
    /** The one-verse view beside the translation button: whether it is on, and its switch */
    focus?: { active: boolean; onToggle: () => void; /** While on, the turns step through verses instead of pages */ onStep: (step: 1 | -1) => void; canStep: (step: 1 | -1) => boolean };
    /** The jump sheet, held by the screen so its title can open it too */
    jump: { visible: boolean; onChange: (visible: boolean) => void };
    /** A reading settings button on the outer right */
    onOpenSettings?: () => void;
}

/**
 * The reading screens' foot, set like a mushaf's: the folio (page number over its juz, or the surah number over its
 * name) in the middle between the turns, the translation on the outer left and the recitation or the reading
 * settings on the outer right. Tapping the folio opens a sheet to jump to a page, a surah or a juz. In the
 * mushaf page view it is also the audio bar: play, its options, and the page's reading progress along the top.
 */
export const MushafPager: React.FC<MushafPagerProps> = ({
    position,
    onGoTo,
    unit = 'page',
    direction = 'mushaf',
    play,
    translationLabel,
    translationActive,
    onOpenTranslation,
    focus,
    jump,
    onOpenSettings,
}) => {
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { t } = useTranslation();
    const insets = useSafeAreaInsets();
    const width = useWindowDimensions().width;
    const wide = width >= WIDE_BREAKPOINT;
    const narrow = width < NARROW_BREAKPOINT;
    const [jumpBy, setJumpBy] = useState<JumpBy>('surah');
    const [numberInput, setNumberInput] = useState('');

    const bySurah = unit === 'surah';
    const listsSurahs = bySurah || jumpBy === 'surah';
    const total = bySurah ? TOTAL_SURAHS : TOTAL_MUSHAF_PAGES;
    const juz = getJuzForPage(position);
    const hasNext = position < total;
    const hasPrevious = position > 1;
    const translationA11y = t('quranPageScreen.translationLabel', { translation: translationLabel });
    const surahName = bySurah ? getSurahNameByNumber(t, position) : '';
    // On a page, the last surah that has begun by its end
    const ranges = bySurah ? [] : getVerseRangesForPage(position);
    const currentSurah = bySurah ? position : ranges[ranges.length - 1]?.[0];
    const elsewhere = play?.readingElsewhere && play.readingElsewhere !== position ? play.readingElsewhere : null;

    const openJump = () => {
        setNumberInput('');
        jump.onChange(true);
    };
    const closeJump = () => jump.onChange(false);
    const jumpTo = (target: number) => {
        closeJump();
        if (target !== position) onGoTo(target);
    };
    const submitNumber = () => {
        const parsed = Number.parseInt(numberInput, 10);
        if (Number.isNaN(parsed)) return;
        jumpTo(Math.min(Math.max(parsed, 1), total));
    };

    const turn = (step: 1 | -1) => {
        const byVerse = !!focus?.active;
        const enabled = byVerse ? focus.canStep(step) : step === 1 ? hasNext : hasPrevious;
        const label = byVerse
            ? t(step === 1 ? 'quranPageScreen.nextVerseA11y' : 'quranPageScreen.previousVerseA11y')
            : bySurah
                ? t(step === 1 ? 'quranPageScreen.nextSurahA11y' : 'quranPageScreen.previousSurahA11y')
                : t(step === 1 ? 'quranPageScreen.nextPageA11y' : 'quranPageScreen.previousPageA11y');
        // A mushaf turns its next page from the left; a book read left to right from the right
        const onLeft = (step === 1) === (direction === 'mushaf');
        const Chevron = onLeft ? ChevronLeft : ChevronRight;
        return (
            <TouchableOpacity
                style={[styles.iconButton, !enabled && common.disabled]}
                disabled={!enabled}
                onPress={() => (byVerse ? focus.onStep(step) : onGoTo(position + step))}
                accessibilityRole="button"
                accessibilityLabel={label}
            >
                <Chevron size={24} color={theme.iconPrimary} />
            </TouchableOpacity>
        );
    };
    const leftTurn = turn(direction === 'mushaf' ? 1 : -1);
    const rightTurn = turn(direction === 'mushaf' ? -1 : 1);

    return (
        <View style={[styles.bar, !!play?.progressVerseIds && styles.barReading]}>
            {play?.progressVerseIds && <PageProgressLine verseIds={play.progressVerseIds} />}
            <View style={[styles.row, narrow && styles.rowNarrow]}>
                <View style={[styles.side, narrow && styles.sideNarrow]}>
                    <TouchableOpacity
                        style={[styles.iconButton, wide && styles.translationWide]}
                        onPress={onOpenTranslation}
                        accessibilityRole="button"
                        accessibilityLabel={translationA11y}
                    >
                        <Languages size={20} color={translationActive ? theme.accent : theme.textSecondary} style={styles.translationIcon} />
                        {wide && (
                            <Text style={[styles.translationText, translationActive && styles.translationTextActive]} numberOfLines={1}>
                                {translationA11y}
                            </Text>
                        )}
                    </TouchableOpacity>
                    {focus && (
                        <TouchableOpacity
                            style={styles.iconButton}
                            onPress={focus.onToggle}
                            accessibilityRole="button"
                            accessibilityState={{ selected: focus.active }}
                            accessibilityLabel={t(focus.active ? 'quranPageScreen.focusOff' : 'quranPageScreen.focusOn')}
                        >
                            {focus.active
                                ? <Minimize2 size={20} color={theme.accent} />
                                : <Maximize2 size={20} color={theme.textSecondary} />}
                        </TouchableOpacity>
                    )}
                </View>

                <View style={styles.center}>
                    {leftTurn}

                    <View style={styles.folio}>
                        <TouchableOpacity
                            style={[styles.folioButton, !elsewhere && styles.folioButtonFull]}
                            onPress={openJump}
                            accessibilityRole="button"
                            accessibilityLabel={bySurah
                                ? t('quranPageScreen.surahFolioA11y', { number: position, name: surahName })
                                : t('quranPageScreen.folioA11y', { page: position, juz })}
                        >
                            <View style={styles.folioLine}>
                                <View style={styles.folioRule} />
                                <Text style={styles.folioNumber}>{position}</Text>
                                <View style={styles.folioRule} />
                            </View>
                            {!elsewhere && (
                                <Text style={styles.folioJuz} numberOfLines={1}>
                                    {bySurah ? surahName : t('quranPageScreen.juz', { number: juz })}
                                </Text>
                            )}
                        </TouchableOpacity>
                        {elsewhere && (
                            // The recitation is on another page: its number, a tap away
                            <TouchableOpacity
                                style={styles.elsewhere}
                                onPress={() => onGoTo(elsewhere)}
                                hitSlop={ELSEWHERE_HIT_SLOP}
                                accessibilityRole="button"
                                accessibilityLabel={t('quranPageScreen.readingElsewhereA11y', { page: elsewhere })}
                            >
                                <Volume2 size={11} color={theme.accent} />
                                <Text style={styles.elsewhereText}>{elsewhere}</Text>
                            </TouchableOpacity>
                        )}
                    </View>

                    {rightTurn}
                </View>

                <View style={[styles.side, styles.sideEnd, narrow && styles.sideNarrow]}>
                    {onOpenSettings && (
                        <TouchableOpacity
                            style={styles.iconButton}
                            onPress={onOpenSettings}
                            accessibilityRole="button"
                            accessibilityLabel={t('mealReader.settings')}
                        >
                            <SlidersHorizontal size={20} color={theme.textSecondary} />
                        </TouchableOpacity>
                    )}
                    {play?.onOpenOptions && (
                        <TouchableOpacity
                            style={styles.optionsButton}
                            onPress={play.onOpenOptions}
                            accessibilityRole="button"
                            accessibilityLabel={t('audioBar.optionsTitle')}
                        >
                            <Headphones size={20} color={theme.textSecondary} />
                        </TouchableOpacity>
                    )}
                    {play && (
                        <TouchableOpacity
                            style={styles.playButton}
                            onPress={play.onPress}
                            onLongPress={play.onOpenOptions}
                            accessibilityRole="button"
                            accessibilityLabel={play.labels
                                ? (play.playing ? play.labels.stop : play.labels.play)
                                : t(play.playing ? 'quranPageScreen.pause' : 'quranPageScreen.playPage')}
                        >
                            {play.loading ? (
                                <ActivityIndicator size="small" color={theme.headerText} />
                            ) : play.playing && play.labels ? (
                                <Square size={16} color={theme.headerText} fill={theme.headerText} />
                            ) : play.playing ? (
                                <Pause size={18} color={theme.headerText} fill={theme.headerText} />
                            ) : (
                                <Play size={18} color={theme.headerText} fill={theme.headerText} style={styles.playIcon} />
                            )}
                        </TouchableOpacity>
                    )}
                </View>
            </View>

            <SlidingModal visible={jump.visible} onRequestClose={closeJump}>
                <View style={common.sheetOverlay}>
                    <Pressable style={StyleSheet.absoluteFill} onPress={closeJump} accessibilityLabel={t('quranPageScreen.close')} />
                    <View style={[common.sheetContainer, { paddingBottom: SPACING.lg + insets.bottom }]}>
                        <View style={common.sheetHandle} />
                        <View style={[common.pickerHeader, styles.sheetHeader]}>
                            <Text style={common.pickerHeaderTitle}>{t(bySurah ? 'quranPageScreen.goToSurah' : 'quranPageScreen.goTo')}</Text>
                            <TouchableOpacity onPress={closeJump} style={common.pickerCloseButton} accessibilityRole="button" accessibilityLabel={t('quranPageScreen.close')}>
                                <Text style={common.pickerCloseButtonText}>✕</Text>
                            </TouchableOpacity>
                        </View>
                        <View style={[styles.sheetBody, listsSurahs && styles.sheetBodyList]}>
                            <View style={styles.pageField}>
                                <TextInput
                                    style={styles.pageInput}
                                    value={numberInput}
                                    onChangeText={text => setNumberInput(text.replace(/[^0-9]/g, ''))}
                                    onSubmitEditing={submitNumber}
                                    keyboardType="number-pad"
                                    returnKeyType="go"
                                    maxLength={3}
                                    placeholder={`1–${total}`}
                                    placeholderTextColor={theme.textSecondary}
                                    accessibilityLabel={t(bySurah ? 'quranPageScreen.surahNumberA11y' : 'quranPageScreen.pageNumberA11y')}
                                />
                                <TouchableOpacity
                                    style={[styles.goButton, !numberInput && common.disabled]}
                                    disabled={!numberInput}
                                    onPress={submitNumber}
                                    accessibilityRole="button"
                                    accessibilityLabel={t('quranPageScreen.go')}
                                >
                                    <Text style={styles.goText}>{t('quranPageScreen.go')}</Text>
                                </TouchableOpacity>
                            </View>

                            {!bySurah && (
                                <View style={styles.jumpChoices}>
                                    <RuledChoice label={t('quranPageScreen.surahTitle')} selected={jumpBy === 'surah'} onPress={() => setJumpBy('surah')} />
                                    <RuledChoice label={t('quranPageScreen.juzTitle')} selected={jumpBy === 'juz'} onPress={() => setJumpBy('juz')} />
                                </View>
                            )}
                            {listsSurahs ? (
                                <ScrollView
                                    style={styles.surahList}
                                    contentOffset={{ x: 0, y: Math.max(0, (currentSurah - 3) * SURAH_ROW_HEIGHT) }}
                                    accessibilityRole="radiogroup"
                                >
                                    {SURAH_NUMBERS.map(number => {
                                        const active = number === currentSurah;
                                        return (
                                            <TouchableOpacity
                                                key={number}
                                                style={[styles.surahRow, active && common.pickerOptionSelected]}
                                                onPress={() => jumpTo(bySurah ? number : getPageForVerse(number, 1) ?? 1)}
                                                accessibilityRole="radio"
                                                accessibilityState={{ selected: active }}
                                            >
                                                <Text style={[common.text, common.flex1, active && common.textStrong]} numberOfLines={1}>
                                                    {`${number}. ${getSurahNameByNumber(t, number)}`}
                                                </Text>
                                                {!bySurah && <Text style={styles.surahPage}>{getPageForVerse(number, 1)}</Text>}
                                            </TouchableOpacity>
                                        );
                                    })}
                                </ScrollView>
                            ) : (
                                <View style={styles.juzGrid} accessibilityRole="radiogroup">
                                    {JUZ_NUMBERS.map(number => {
                                        const active = number === juz;
                                        return (
                                            <TouchableOpacity
                                                key={number}
                                                style={[common.segment, styles.juzCell, active && common.segmentActive]}
                                                onPress={() => (active ? closeJump() : jumpTo(getJuzStartPage(number)))}
                                                accessibilityRole="radio"
                                                accessibilityState={{ selected: active }}
                                                accessibilityLabel={t('quranPageScreen.juz', { number })}
                                            >
                                                <Text style={[common.segmentText, styles.juzText, active && common.segmentTextActive]}>{number}</Text>
                                                {active && <View style={common.segmentGilding} />}
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            )}
                        </View>
                    </View>
                </View>
            </SlidingModal>
        </View>
    );
};
