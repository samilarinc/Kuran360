import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '@/contexts/ThemeContext';
import { FONT_SIZES, SPACING, Theme } from '@/theme';

/** A section's name between two gilded hairlines, like a heading band in a mushaf. */
export const RuledHeading: React.FC<{ title: string }> = ({ title }) => {
    const styles = useThemedStyles(createStyles);
    return (
        <View style={styles.row}>
            <View style={styles.rule} />
            <Text style={styles.title} accessibilityRole="header">{title}</Text>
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
    rule: {
        flex: 1,
        minWidth: SPACING.md,
        height: 1,
        backgroundColor: theme.accent + '55',
    },
    title: {
        flexShrink: 1,
        textAlign: 'center',
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        color: theme.accent,
    },
});
