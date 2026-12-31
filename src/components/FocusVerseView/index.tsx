import React from 'react';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { ArabicText } from '@/components/ArabicText';
import { TajweedVerseText } from '@/components/TajweedText';
import { useThemedStyles } from '@/contexts/ThemeContext';
import { TRANSLATION_FONT_FAMILY } from '@/constants/fonts';
import { formatVerseNumber, VerseNumberStyle } from '@/utils/numerals';
import { Verse } from '@/types';
import { FONT_SIZES, SPACING, Theme } from '@/theme';

interface FocusVerseViewProps {
    verse: Verse;
    /** "Bakara · 255", over the verse */
    reference: string;
    /** The translation under the verse */
    translation: string;
    /** The Arabic size the reader chose; the verse is set a little larger on its own screen */
    fontSize: number;
    verseNumberStyle: VerseNumberStyle;
    /** A tap on the verse opens its actions */
    onPress: () => void;
    /** A tap beside the verse, while its actions are open */
    onPressBlank?: () => void;
    playing: boolean;
}

/**
 * One verse, with its translation, filling the page view: the mukabele look. It follows the recitation verse by verse
 * and turns with a swipe; a verse longer than the screen scrolls.
 */
export const FocusVerseView: React.FC<FocusVerseViewProps> = ({ verse, reference, translation, fontSize, verseNumberStyle, onPress, onPressBlank, playing }) => {
    const styles = useThemedStyles(createStyles);
    const arabicSize = fontSize * 1.2;
    const translationSize = Math.max(16, fontSize * 0.7);

    return (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <Pressable style={styles.blank} onPress={onPressBlank} disabled={!onPressBlank} accessible={false} focusable={false}>
                <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={onPress}
                    style={[styles.card, playing && styles.cardPlaying]}
                    accessibilityRole="button"
                    accessibilityLabel={reference}
                >
                    <Text style={styles.reference}>{reference}</Text>
                    <ArabicText style={[styles.arabic, { fontSize: arabicSize, lineHeight: arabicSize * 2.1 }]}>
                        <TajweedVerseText verse={verse} />
                        {' '}
                        <Text style={[styles.mark, { fontSize: Math.max(14, arabicSize * 0.55) }]}>
                            {`﴿${formatVerseNumber(verse.number, verseNumberStyle)}﴾`}
                        </Text>
                    </ArabicText>
                    <View style={styles.rule} />
                    <Text style={[styles.translation, { fontSize: translationSize, lineHeight: translationSize * 1.55 }]}>{translation}</Text>
                </TouchableOpacity>
            </Pressable>
        </ScrollView>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    scroll: {
        flex: 1,
    },
    content: {
        flexGrow: 1,
    },
    blank: {
        flexGrow: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: SPACING.lg,
    },
    card: {
        width: '100%',
        maxWidth: 760,
        alignItems: 'center',
        gap: SPACING.md,
        paddingVertical: SPACING.lg,
        paddingHorizontal: SPACING.md,
        borderRadius: 16,
    },
    cardPlaying: {
        backgroundColor: theme.primary + '1A',
    },
    reference: {
        fontSize: FONT_SIZES.small,
        fontWeight: '600',
        color: theme.textSecondary,
        fontVariant: ['tabular-nums'],
    },
    arabic: {
        color: theme.text,
        textAlign: 'center',
        writingDirection: 'rtl',
    },
    mark: {
        color: theme.primary,
        fontWeight: '600',
    },
    rule: {
        width: 40,
        height: 1,
        backgroundColor: theme.accent,
        opacity: 0.6,
    },
    translation: {
        color: theme.text,
        textAlign: 'center',
        fontFamily: TRANSLATION_FONT_FAMILY,
    },
});
