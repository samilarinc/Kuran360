import React from 'react';
import { StyleProp, ViewStyle } from 'react-native';
import { Hand, House, ThermometerSun, Venus } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { PlaceListRow } from '@/components/PlaceListRow';
import { Feature, FEATURES, featureVerdict, formatDistance, overallScore, Sadirvan } from '@/services/sadirvan';

/** The features' icons, in the rows and on the filters */
export const FEATURE_ICONS: Record<Feature, typeof House> = {
    hotWater: ThermometerSun,
    women: Venus,
    indoor: House,
    towel: Hand,
};

interface SadirvanListRowProps {
    item: Sadirvan & { distanceM: number | null };
    locale: string;
    /** Show the women's section's score in place of the whole şadırvan's */
    women: boolean;
    onPress: () => void;
    style?: StyleProp<ViewStyle>;
}

/** One şadırvan in the list */
export const SadirvanListRow: React.FC<SadirvanListRowProps> = ({ item, locale, women, onPress, style }) => {
    const { t } = useTranslation();

    const distance = item.distanceM === null ? undefined : formatDistance(item.distanceM, locale);
    const { average, count } = overallScore(item.stats, women);
    const features = FEATURES.filter(feature => featureVerdict(item.stats, feature) === true);
    const rating = count
        ? `${t('sadirvan.ratingValue', { value: average.toLocaleString(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 }) })}, ${t('sadirvan.ratingCount', { count })}`
        : t('sadirvan.noRatings');
    const label = [item.name, distance, rating, item.mosque?.name, ...features.map(f => t(`sadirvan.features.${f}`))]
        .filter(Boolean)
        .join(', ');

    return (
        <PlaceListRow
            name={item.name}
            distance={distance}
            mosqueName={item.mosque?.name}
            average={average}
            count={count}
            locale={locale}
            featureIcons={features.map(f => FEATURE_ICONS[f])}
            accessibilityLabel={label}
            onPress={onPress}
            style={style}
        />
    );
};
