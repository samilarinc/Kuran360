import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { Hand, House, Landmark, ThermometerSun, Venus } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { RatingChip } from '@/components/RatingChip';
import { screenLinkProps } from '@/navigation/webLinks';
import { Feature, FEATURES, featureVerdict, formatDistance, overallAverage, Sadirvan } from '@/services/sadirvan';
import { FONT_SIZES, SPACING, Theme } from '@/theme';

const FEATURE_ICONS: Record<Feature, typeof House> = {
    hotWater: ThermometerSun,
    women: Venus,
    indoor: House,
    towel: Hand,
};

interface SadirvanListRowProps {
    item: Sadirvan & { distanceM: number };
    locale: string;
    onPress: () => void;
    style?: StyleProp<ViewStyle>;
}

/** One şadırvan in the nearby list: distance first (the list's order), name and mosque, then score and features on the right */
export const SadirvanListRow: React.FC<SadirvanListRowProps> = ({ item, locale, onPress, style }) => {
    const { t } = useTranslation();
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    const distance = formatDistance(item.distanceM, locale);
    const average = overallAverage(item.stats);
    const features = FEATURES.filter(feature => featureVerdict(item.stats, feature) === true);
    const rating = item.stats.count
        ? `${t('sadirvan.ratingValue', { value: average.toLocaleString(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 }) })}, ${t('sadirvan.ratingCount', { count: item.stats.count })}`
        : t('sadirvan.noRatings');
    const label = [item.name, distance, rating, item.mosque?.name, ...features.map(f => t(`sadirvan.features.${f}`))]
        .filter(Boolean)
        .join(', ');

    return (
        <TouchableOpacity
            style={[styles.row, style]}
            onPress={onPress}
            activeOpacity={0.6}
            accessibilityRole="button"
            accessibilityLabel={label}
            {...screenLinkProps}
        >
            <Text style={styles.distance} numberOfLines={1}>{distance}</Text>
            <View style={styles.text}>
                <Text style={styles.name} numberOfLines={2}>{item.name}</Text>
                {item.mosque && (
                    <View style={styles.mosque}>
                        <Landmark size={12} color={theme.textSecondary} />
                        <Text style={styles.mosqueName} numberOfLines={1}>{item.mosque.name}</Text>
                    </View>
                )}
            </View>
            <View style={styles.meta}>
                <RatingChip value={average} count={item.stats.count} locale={locale} />
                {features.length > 0 && (
                    <View style={styles.features}>
                        {features.map(feature => {
                            const Icon = FEATURE_ICONS[feature];
                            return <Icon key={feature} size={14} color={theme.iconPrimary} />;
                        })}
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
            width: 48,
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
