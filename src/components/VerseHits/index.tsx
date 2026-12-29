import React, { memo, useEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppButton } from '@/components/AppButton';
import { ArabicText } from '@/components/ArabicText';
import { SearchResult } from '@/components/SearchResultItem';
import { VerseRose } from '@/components/VerseRose';
import { TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';
import { CommonStyles, useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useScreenState } from '@/hooks/useScreenState';
import { screenLinkProps } from '@/navigation/webLinks';
import { FONT_SIZES, SPACING, Theme } from '@/theme';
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
}

/** A verse the word was found in: its number in the margin, the found words in gold ink */
const VerseHit = memo(({ result, verseNumberStyle, onPress }: VerseHitProps) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { verse, surah, matchedField, matchedText, matchedRange = NO_MATCH } = result;
    const verseNumber = formatVerseNumber(verse.number, verseNumberStyle);
    // The verse itself is never cut short, only its transliteration and translations
    const excerpt = useMemo(() => excerptAround(matchedText, matchedRange), [matchedText, matchedRange]);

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
    /** Results per surah in mushaf order */
    counts: number[];
    /** Changes with every new search: the list starts again from its first page */
    searchKey: string;
    verseNumberStyle: VerseNumberStyle;
    /** Must keep its identity between renders, or every row is drawn again while results come in */
    onPress: (result: SearchResult) => void;
}

/** The found verses under their surahs' names, like a concordance */
export const VerseHits: React.FC<VerseHitsProps> = ({ results, counts, searchKey, verseNumberStyle, onPress }) => {
    const { common } = useTheme();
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
                    {result.surah.number !== shown[index - 1]?.surah.number && (
                        <View style={styles.heading}>
                            <Text style={styles.surahName} accessibilityRole="header">{getSurahName(t, result.surah)}</Text>
                            <View style={styles.rule} />
                            <Text style={common.smallText}>{counts[result.surah.number - 1]}</Text>
                        </View>
                    )}
                    <VerseHit result={result} verseNumberStyle={verseNumberStyle} onPress={onPress} />
                </React.Fragment>
            ))}
            {visibleCount < results.length && (
                <AppButton
                    title={t('searchScreen.showMore', { count: Math.min(PAGE_SIZE, results.length - visibleCount) })}
                    variant="outline"
                    onPress={() => setVisibleCount(count => count + PAGE_SIZE)}
                />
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
