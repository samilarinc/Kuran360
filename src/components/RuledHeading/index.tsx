import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';
import { useThemedStyles } from '@/contexts/ThemeContext';
import { FONT_SIZES, SPACING, Theme } from '@/theme';

interface RuledHeadingProps {
    title: string;
    /** `start` sets the name at the start of the line in the reading serif, with one hairline after it */
    align?: 'center' | 'start';
}

/** A section's name between two gilded hairlines, like a heading band in a mushaf. */
export const RuledHeading: React.FC<RuledHeadingProps> = ({ title, align = 'center' }) => {
    const styles = useThemedStyles(createStyles);
    const atStart = align === 'start';
    return (
        <View style={[styles.row, atStart && styles.rowStart]}>
            {!atStart && <View style={styles.rule} />}
            <Text style={[styles.title, atStart && styles.titleStart]} accessibilityRole="header">{title}</Text>
            <View style={styles.rule} />
        </View>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.md,
        marginTop: SPACING.lg,
        marginBottom: SPACING.sm,
    },
    rowStart: {
        marginBottom: 0,
    },
    rule: {
        flex: 1,
        height: 1,
        backgroundColor: theme.accent + '55',
    },
    title: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        color: theme.accent,
    },
    // No fontWeight: Android drops a bundled family when asked for another weight
    titleStart: {
        flexShrink: 1,
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        fontSize: FONT_SIZES.large,
        fontWeight: undefined,
        color: theme.iconPrimary,
    },
});
