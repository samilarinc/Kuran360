import React, { useRef } from 'react';
import { LayoutChangeEvent, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ArabicText } from '@/components/ArabicText';
import { RuledHeading } from '@/components/RuledHeading';
import { TajweedVerseText } from '@/components/TajweedText';
import { TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { useSettings } from '@/contexts/SettingsContext';
import { CommonStyles, useThemedStyles } from '@/contexts/ThemeContext';
import { screenLinkProps, webSelectable } from '@/navigation/webLinks';
import { noteMark, paragraphVerses, Sermon, SermonRun, SermonVerses } from '@/services/hutbe';
import { FONT_SIZES, SPACING, Theme } from '@/theme';
import type { Verse } from '@/types';
import { formatVerseNumber } from '@/utils/numerals';
import { getSurahNameByNumber } from '@/utils/surahName';

const LINE_HEIGHT = 1.65;
const ARABIC_SCALE = 1.45;
// Room left above a paragraph or footnote that is scrolled to
const SCROLL_MARGIN = SPACING.xl;

export const verseKey = (surah: number, verse: number) => `${surah}:${verse}`;

interface SermonTextProps {
    sermon: Sermon;
    /** The verses the footnotes refer to, by verseKey; those not on the device are left out */
    verses: Map<string, Verse>;
    fontSize: number;
    /** Scrolls the page to a height within this text */
    onScrollTo: (y: number) => void;
}

/** A sermon's text: each address over its paragraphs, the verses they quote in Arabic under them, the footnotes at the end. */
export const SermonText: React.FC<SermonTextProps> = ({ sermon, verses, fontSize, onScrollTo }) => {
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { goToSurahVerse } = useNavigationHelpers();
    const { settings } = useSettings();
    // Heights for going between a mark and its footnote; a block's is within its section
    const tops = useRef(new Map<string, number>()).current;
    const measure = (key: string) => (event: LayoutChangeEvent) => { tops.set(key, event.nativeEvent.layout.y); };
    const scrollTo = (section: string, block: string) =>
        onScrollTo((tops.get(section) ?? 0) + (tops.get(block) ?? 0) - SCROLL_MARGIN);

    const text = [styles.text, { fontSize, lineHeight: fontSize * LINE_HEIGHT }];
    const noteSize = Math.max(FONT_SIZES.small, fontSize - 3);
    const noteText = [styles.text, { fontSize: noteSize, lineHeight: noteSize * LINE_HEIGHT }];
    // Where each footnote's mark is, to come back from the footnote
    const markPlaces = new Map<number, [section: string, block: string]>();

    const renderRun = (run: SermonRun, i: number) => {
        if (!('n' in run)) return run.b ? <Text key={i} style={styles.bold}>{run.t}</Text> : run.t;
        return (
            <Text
                key={i}
                style={styles.mark}
                onPress={() => scrollTo('notes', `note-${run.n}`)}
                accessibilityRole="link"
                accessibilityLabel={t('hutbeScreen.note', { number: run.n })}
            >
                {/* The thin spaces widen what a finger has to hit */}
                {`\u2009${noteMark(run.n)}\u2009`}
            </Text>
        );
    };

    const renderVerses = ({ surah, from, to }: SermonVerses) => {
        const numbers = Array.from({ length: to - from + 1 }, (_, i) => from + i);
        const found = numbers.map(number => verses.get(verseKey(surah, number))).filter((verse): verse is Verse => !!verse);
        if (found.length < numbers.length) return null;
        const arabicSize = Math.round(fontSize * ARABIC_SCALE);
        return (
            <TouchableOpacity
                key={`${surah}:${from}`}
                style={styles.verse}
                onPress={() => void goToSurahVerse(surah, from - 1)}
                activeOpacity={0.6}
                accessibilityRole="link"
                {...screenLinkProps}
            >
                <ArabicText style={[styles.arabic, webSelectable, { fontSize: arabicSize, lineHeight: arabicSize * 1.9 }]}>
                    {found.map((verse, i) => (
                        <React.Fragment key={verse.id}>
                            {i > 0 && ' '}
                            <TajweedVerseText verse={verse} />
                            {found.length > 1 && (
                                <Text style={[styles.verseNumber, { fontSize: Math.round(arabicSize * 0.6) }]}>
                                    {` ﴿${formatVerseNumber(verse.number, settings.verseNumberStyle)}﴾`}
                                </Text>
                            )}
                        </React.Fragment>
                    ))}
                </ArabicText>
                <Text style={[noteText, styles.reference]}>
                    {`${getSurahNameByNumber(t, surah)} ${from === to ? from : `${from}-${to}`}`}
                </Text>
            </TouchableOpacity>
        );
    };

    return (
        <View>
            {sermon.sections.map(({ heading, paragraphs }, s) => (
                <View key={s} onLayout={measure(`section-${s}`)}>
                    {heading !== '' && (
                        <Text style={[text, styles.heading]} accessibilityRole="header">{heading}</Text>
                    )}
                    {paragraphs.map((paragraph, p) => {
                        const block = `${s}-${p}`;
                        for (const run of paragraph) if ('n' in run) markPlaces.set(run.n, [`section-${s}`, block]);
                        return (
                            <React.Fragment key={p}>
                                <View style={styles.paragraph} onLayout={measure(block)}>
                                    <Text style={text}>{paragraph.map(renderRun)}</Text>
                                </View>
                                {paragraphVerses(paragraph, sermon.notes).map(renderVerses)}
                            </React.Fragment>
                        );
                    })}
                </View>
            ))}
            {sermon.notes.length > 0 && (
                <View onLayout={measure('notes')}>
                    <RuledHeading title={t('hutbeScreen.notes')} />
                    {sermon.notes.map((note, i) => {
                        const place = markPlaces.get(i + 1);
                        const verse = note.verses?.[0];
                        return (
                            <View key={i} style={styles.note} onLayout={measure(`note-${i + 1}`)}>
                                <Text
                                    style={[noteText, styles.noteNumber]}
                                    onPress={place && (() => scrollTo(...place))}
                                    accessibilityRole="link"
                                    accessibilityLabel={t('hutbeScreen.note', { number: i + 1 })}
                                >
                                    {i + 1}
                                </Text>
                                <Text
                                    style={[noteText, styles.noteText, verse && styles.noteLink]}
                                    {...(verse && {
                                        onPress: () => void goToSurahVerse(verse.surah, verse.from - 1),
                                        accessibilityRole: 'link' as const,
                                        ...screenLinkProps,
                                    })}
                                >
                                    {note.text}
                                </Text>
                            </View>
                        );
                    })}
                </View>
            )}
        </View>
    );
};

// The reading serif has no superscript digits past ³, and a mark drawn from two fonts is uneven
const MARK_FONT = Platform.select({ web: 'system-ui, sans-serif', ios: 'System', default: 'sans-serif' });

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    text: {
        ...common.mealText,
    },
    // A weight would make Android drop the family; the serif's semibold is a font of its own
    bold: {
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
    },
    heading: {
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        color: theme.iconPrimary,
        marginTop: SPACING.lg,
        marginBottom: SPACING.xs,
    },
    paragraph: {
        marginBottom: SPACING.md,
    },
    mark: {
        fontFamily: MARK_FONT,
        color: theme.accent,
    },
    verse: {
        alignItems: 'center',
        paddingTop: SPACING.sm,
        paddingBottom: SPACING.lg,
        paddingHorizontal: SPACING.md,
    },
    arabic: {
        color: theme.text,
        textAlign: 'center',
        writingDirection: 'rtl',
    },
    verseNumber: {
        color: theme.accent,
    },
    reference: {
        color: theme.accent,
        textAlign: 'center',
        marginTop: SPACING.xs,
    },
    note: {
        flexDirection: 'row',
        gap: SPACING.sm,
    },
    noteNumber: {
        minWidth: 28,
        paddingVertical: SPACING.xs,
        color: theme.accent,
        fontVariant: ['tabular-nums'],
    },
    noteText: {
        flex: 1,
        paddingVertical: SPACING.xs,
        color: theme.textSecondary,
    },
    noteLink: {
        color: theme.iconPrimary,
    },
});
