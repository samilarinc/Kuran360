import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Star } from 'lucide-react-native';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { FONT_SIZES, Theme } from '@/theme';

interface RatingChipProps {
    /** Average score; ignored while count is 0 */
    value: number;
    /** How many ratings the average is made of; 0 shows a quiet dash */
    count: number;
    locale: string;
    accessibilityLabel?: string;
}

/** A compact score: gold star, the average at body size and the rating count small beside it */
export const RatingChip: React.FC<RatingChipProps> = ({ value, count, locale, accessibilityLabel }) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const rated = count > 0;

    return (
        <View style={styles.chip} accessibilityLabel={accessibilityLabel}>
            <Star size={15} color={rated ? theme.accent : theme.border} fill={rated ? theme.accent : 'transparent'} />
            {rated ? (
                <>
                    <Text style={styles.value}>
                        {value.toLocaleString(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 })}
                    </Text>
                    <Text style={styles.count}>({count.toLocaleString(locale)})</Text>
                </>
            ) : (
                <Text style={styles.none}>—</Text>
            )}
        </View>
    );
};

const createStyles = (theme: Theme) =>
    StyleSheet.create({
        chip: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
        },
        value: {
            fontSize: FONT_SIZES.medium,
            fontWeight: '700',
            color: theme.text,
            fontVariant: ['tabular-nums'],
        },
        count: {
            fontSize: FONT_SIZES.small,
            color: theme.textSecondary,
            fontVariant: ['tabular-nums'],
        },
        none: {
            fontSize: FONT_SIZES.medium,
            color: theme.textSecondary,
        },
    });
