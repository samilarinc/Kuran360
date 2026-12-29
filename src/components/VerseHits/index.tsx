import React, { memo, useEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react-native';
import { ArabicText } from '@/components/ArabicText';
import { SearchResult } from '@/components/SearchResultItem';
import { VerseRose } from '@/components/VerseRose';
import { TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';
import { CommonStyles, useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useScreenState } from '@/hooks/useScreenState';
import { screenLinkProps } from '@/navigation/webLinks';
import { FONT_SIZES, SPACING, Theme, TOUCH } from '@/theme';
import { getMatchedWords } from '@/utils/arabicText';
import { formatVerseNumber, VerseNumberStyle } from '@/utils/numerals';
import { getSurahName } from '@/utils/surahName';
import { excerptAround } from '@/utils/verseSearch';

// A common word matches thousands of verses: they are drawn a page at a time so the screen stays responsive
const PAGE_SIZE = 50;
const ROSE_SIZE = 34;
const NO_MATCH = { start: 0, end: 0 };

interface VerseHitProps {
    result: SearchResult;
    verseNumberStyle: VerseNumberStyle;
    onPress: (result: SearchResult) => void;
    /** The surah's name over the verse, where no heading says it */
    named: boolean;
}

/** A verse the word was found in: its number in the margin, the found words in gold ink */
const VerseHit = memo(({ result, verseNumberStyle, onPress, named }: VerseHitProps) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { verse, surah, matchedField, matchedText, matchedRange = NO_MATCH, strength } = result;
    const verseNumber = formatVerseNumber(verse.number, verseNumberStyle);
    // The verse itself is never cut short, only its transliteration and translations; and those only around a found word
    const excerpt = useMemo(
        () => (matchedRange === NO_MATCH ? { text: matchedText, ...NO_MATCH } : excerptAround(matchedText, matchedRange)),
        [matchedText, matchedRange],
    );

    return (
        <TouchableOpacity
            style={styles.hit}
            onPress={() => onPress(result)}
            activeOpacity={0.6}
            accessibilityLabel={`${t('searchScreen.resultVerse', { surahName: getSurahName(t, surah), verseNumber })}. ${excerpt.text}`}
            {...screenLinkProps}
        >
            <View style={styles.rose}>
                <VerseRose size={ROSE_SIZE} fill={theme.featured} ring={theme.featuredIcon} />
                <View style={styles.numberOverlay}>
                    <Text style={styles.number}>{verseNumber}</Text>
                </View>
            </View>
            <View style={common.flex1}>
                {named && (
                    <View style={[common.rowBetween, common.gapSm, styles.nameLine]}>
                        <Text style={[styles.surahName, common.flex1]}>{getSurahName(t, surah)}</Text>
                        {strength && <Text style={[common.smallText, { color: strength.color }]}>{strength.label}</Text>}
                    </View>
                )}
                {matchedField === 'arabic' ? (
                    <ArabicText style={styles.arabic}>
                        {getMatchedWords(verse, matchedRange).map((word, index) => (
                            <Text key={index} style={word.matched && styles.gold}>{word.text}{' '}</Text>
                        ))}
                    </ArabicText>
                ) : (
                    <Text style={common.mealText}>
                        {excerpt.text.slice(0, excerpt.start)}
                        <Text style={[styles.gold, styles.goldLatin]}>{excerpt.text.slice(excerpt.start, excerpt.end)}</Text>
                        {excerpt.text.slice(excerpt.end)}
                    </Text>
                )}
                <Text style={common.smallText}>
                    {matchedField === 'translation'
                        ? result.translationName || t('searchScreen.defaultTranslationLabel')
                        : t(`searchScreen.matchField.${matchedField}`)}
                </Text>
            </View>
        </TouchableOpacity>
    );
});
VerseHit.displayName = 'VerseHit';

interface VerseHitsProps {
    results: SearchResult[];
    /** Results per surah in mushaf order; left out for results in order of relevance, which aren't gathered under surahs */
    counts?: number[];
    /** Changes with every new search: the list starts again from its first page */
    searchKey: string;
    verseNumberStyle: VerseNumberStyle;
    /** Must keep its identity between renders, or every row is drawn again while results come in */
    onPress: (result: SearchResult) => void;
}

/** The found verses under their surahs' names, like a concordance */
export const VerseHits: React.FC<VerseHitsProps> = ({ results, counts, searchKey, verseNumberStyle, onPress }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    // Kept with the screen, so coming back from a verse shows the same pages
    const [visibleCount, setVisibleCount] = useScreenState('resultsVisibleCount', PAGE_SIZE);
    const shownKey = useRef(searchKey);
    useEffect(() => {
        if (shownKey.current === searchKey) return;
        shownKey.current = searchKey;
        setVisibleCount(PAGE_SIZE);
    }, [searchKey, setVisibleCount]);

    const shown = results.slice(0, visibleCount);
    return (
        <View>
            {shown.map((result, index) => (
                <React.Fragment key={`${result.surah.number}-${result.verse.number}`}>
                    {counts && result.surah.number !== shown[index - 1]?.surah.number && (
                        <View style={styles.heading}>
                            <Text style={styles.surahName} accessibilityRole="header">{getSurahName(t, result.surah)}</Text>
                            <View style={styles.rule} />
                            <Text style={common.smallText}>{counts[result.surah.number - 1]}</Text>
                        </View>
                    )}
                    <VerseHit result={result} verseNumberStyle={verseNumberStyle} onPress={onPress} named={!counts} />
                </React.Fragment>
            ))}
            {visibleCount < results.length && (
                <TouchableOpacity
                    style={styles.more}
                    onPress={() => setVisibleCount(count => count + PAGE_SIZE)}
                    activeOpacity={0.6}
                    accessibilityRole="button"
                >
                    <View style={styles.rule} />
                    <Text style={styles.moreText}>
                        {t('searchScreen.showMore', { count: Math.min(PAGE_SIZE, results.length - visibleCount) })}
                    </Text>
                    <ChevronDown size={16} color={theme.accent} />
                    <View style={styles.rule} />
                </TouchableOpacity>
            )}
        </View>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    heading: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.md,
        marginTop: SPACING.md,
    },
    surahName: { fontSize: FONT_SIZES.medium, fontWeight: '600', color: theme.iconPrimary },
    rule: { flex: 1, height: 1, backgroundColor: theme.accent + '55' },
    // Between two gilded hairlines, like the surah names above it
    more: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: TOUCH.min, marginTop: SPACING.md },
    moreText: { fontSize: FONT_SIZES.medium, fontWeight: '600', color: theme.iconPrimary },
    nameLine: { minHeight: common.mealText.lineHeight },
    hit: { flexDirection: 'row', gap: SPACING.md, paddingVertical: SPACING.sm + 2 },
    // Level with the middle of the text's first line
    rose: { width: ROSE_SIZE, height: ROSE_SIZE, marginTop: (common.mealText.lineHeight - ROSE_SIZE) / 2 },
    numberOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
    number: { fontSize: 11, fontWeight: '600', color: theme.featuredIcon },
    arabic: {
        fontSize: FONT_SIZES.arabic,
        lineHeight: FONT_SIZES.arabic * 1.8,
        color: theme.text,
        textAlign: 'right',
        writingDirection: 'rtl',
    },
    gold: { color: theme.accent },
    goldLatin: { fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD },
});
