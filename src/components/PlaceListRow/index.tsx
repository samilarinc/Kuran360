import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { Landmark, LucideIcon } from 'lucide-react-native';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { RatingChip } from '@/components/RatingChip';
import { screenLinkProps } from '@/navigation/webLinks';
import { FONT_SIZES, SPACING, Theme } from '@/theme';

interface PlaceListRowProps {
    name: string;
    /** "350 m"; left out when the user's position isn't known */
    distance?: string;
    /** A mosque the place belongs to, shown small under the name */
    mosqueName?: string | null;
    average: number;
    count: number;
    locale: string;
    /** Icons of the features most raters said the place has */
    featureIcons: LucideIcon[];
    accessibilityLabel: string;
    onPress: () => void;
    style?: StyleProp<ViewStyle>;
}

/** One rated place in a nearby list: distance first (the list's order), name and mosque, then score and features on the right */
export const PlaceListRow: React.FC<PlaceListRowProps> = ({
    name, distance, mosqueName, average, count, locale, featureIcons, accessibilityLabel, onPress, style,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
        <TouchableOpacity
            style={[styles.row, style]}
            onPress={onPress}
            activeOpacity={0.6}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            {...screenLinkProps}
        >
            {!!distance && <Text style={styles.distance} numberOfLines={1}>{distance}</Text>}
            <View style={styles.text}>
                <Text style={styles.name} numberOfLines={2}>{name}</Text>
                {!!mosqueName && (
                    <View style={styles.mosque}>
                        <Landmark size={12} color={theme.textSecondary} />
                        <Text style={styles.mosqueName} numberOfLines={1}>{mosqueName}</Text>
                    </View>
                )}
            </View>
            <View style={styles.meta}>
                <RatingChip value={average} count={count} locale={locale} />
                {featureIcons.length > 0 && (
                    <View style={styles.features}>
                        {featureIcons.map((Icon, i) => <Icon key={i} size={14} color={theme.iconPrimary} />)}
                    </View>
                )}
            </View>
        </TouchableOpacity>
    );
};

const createStyles = (theme: Theme) =>
    StyleSheet.create({
        row: {
            flexDirection: 'row',
            alignItems: 'center',
            minHeight: 44,
            paddingVertical: SPACING.sm + 2,
            paddingHorizontal: SPACING.md,
            gap: SPACING.sm,
        },
        // Fixed width so the names line up; the sort key reads down the left edge
        distance: {
            width: 54,
            fontSize: FONT_SIZES.small + 1,
            fontWeight: '700',
            color: theme.iconPrimary,
            fontVariant: ['tabular-nums'],
        },
        text: {
            flex: 1,
            gap: 2,
        },
        name: {
            fontSize: FONT_SIZES.medium,
            fontWeight: '600',
            color: theme.text,
        },
        mosque: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
        },
        mosqueName: {
            flexShrink: 1,
            fontSize: FONT_SIZES.small,
            color: theme.textSecondary,
        },
        // Score on top, the features under it, right-aligned
        meta: {
            alignItems: 'flex-end',
            gap: 4,
        },
        features: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.sm,
        },
    });
