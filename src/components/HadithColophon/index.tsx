import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '@/contexts/ThemeContext';
import { webSelectable } from '@/navigation/webLinks';
import type { Hadith } from '@/services/hadith';
import { FONT_SIZES, LINE_HEIGHTS, SPACING, Theme } from '@/theme';

type HadithColophonProps = Pick<Hadith, 'attribution' | 'grade'> & {
    centered?: boolean;
    /** On phones; not inside a pressable card, which takes the long press */
    selectable?: boolean;
};

/** What closes a hadith, as in the printed collections: who recorded it, then its grade. */
export const HadithColophon: React.FC<HadithColophonProps> = ({ attribution, grade, centered, selectable }) => {
    const styles = useThemedStyles(createStyles);
    return (
        <View style={styles.colophon}>
            <Text style={[styles.attribution, centered && styles.centered, webSelectable]} selectable={selectable}>{attribution}</Text>
            <Text style={[styles.grade, centered && styles.centered, webSelectable]} selectable={selectable}>{grade}</Text>
        </View>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    colophon: {
        gap: SPACING.xs,
        paddingTop: SPACING.sm,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: theme.border,
    },
    attribution: {
        fontSize: FONT_SIZES.small,
        lineHeight: LINE_HEIGHTS.small,
        fontWeight: '600',
        color: theme.accent,
    },
    grade: {
        fontSize: FONT_SIZES.small,
        lineHeight: LINE_HEIGHTS.small,
        color: theme.textSecondary,
    },
    centered: {
        textAlign: 'center',
    },
});
