import React from 'react';
import { StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import { PenLine } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { FONT_SIZES, SPACING, Theme } from '@/theme';

interface VerseNoteProps {
    note: string;
    /** Tapping the note edits it; without it the note is just shown */
    onPress?: () => void;
    numberOfLines?: number;
    style?: StyleProp<ViewStyle>;
}

/** A verse's note shown quietly: a small pen and the text in the secondary color (under a verse, in the saved list). */
export const VerseNote: React.FC<VerseNoteProps> = ({ note, onPress, numberOfLines = 3, style }) => {
    const { theme } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);

    const content = (
        <>
            <PenLine size={13} color={theme.accent} style={styles.icon} />
            <Text style={styles.text} numberOfLines={numberOfLines}>{note}</Text>
        </>
    );

    if (!onPress) return <View style={[styles.row, style]}>{content}</View>;
    return (
        <TouchableOpacity
            style={[styles.row, style]}
            onPress={onPress}
            activeOpacity={0.6}
            accessibilityRole="button"
            accessibilityLabel={t('noteSheet.editLabel')}
        >
            {content}
        </TouchableOpacity>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    row: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: SPACING.sm - 2,
    },
    // Lined up with the first line of text
    icon: {
        marginTop: 3,
    },
    text: {
        flex: 1,
        fontSize: FONT_SIZES.small + 2,
        lineHeight: (FONT_SIZES.small + 2) * 1.45,
        color: theme.textSecondary,
    },
});
