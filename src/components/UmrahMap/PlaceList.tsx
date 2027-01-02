import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { House, Search } from 'lucide-react-native';
import { FlatList } from '@/components/Scrollable';
import type { MapPoint } from '@/components/LeafletMap';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { distanceM, formatDistance } from '@/services/places';
import type { SavedHotel } from '@/services/savedHotel';
import { SPACING, Theme } from '@/theme';
import { PlaceIndex, PlaceKind, searchPlaces } from '@/utils/mapPlaces';
import { KIND_ICONS } from './kindIcons';
import { placeDetails, placeName, Target, targetOfHotel, targetOfPlace } from './target';

/** What is looked for most, offered before anything is typed */
const KINDS: PlaceKind[] = ['toilets', 'gate', 'hotel', 'food', 'market', 'pharmacy', 'hospital', 'exchange'];

interface PlaceListProps {
    index: PlaceIndex | null;
    query: string;
    /** Distances are from here */
    near: MapPoint;
    hotel: SavedHotel | null;
    onQuery: (query: string) => void;
    onChoose: (target: Target) => void;
}

interface Row {
    key: string;
    Icon: typeof Search;
    title: string;
    details?: string;
    distance?: string;
    onPress: () => void;
}

/** The search's answers, or before one types the hotel and the kinds of places */
export const PlaceList: React.FC<PlaceListProps> = ({ index, query, near, hotel, onQuery, onChoose }) => {
    const { t, i18n } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const typed = query.trim() !== '';

    const rows = useMemo((): Row[] => {
        const distance = (to: MapPoint) => formatDistance(distanceM(near, to), i18n.language);
        if (!typed) {
            return [
                ...(hotel ? [{
                    key: 'hotel', Icon: House, title: hotel.name || t('umrahMap.hotel.mine'), details: hotel.name ? t('umrahMap.hotel.mine') : undefined,
                    distance: distance(hotel), onPress: () => onChoose(targetOfHotel(hotel, t)),
                }] : []),
                ...KINDS.map(kind => {
                    const title = t(`umrahMap.kinds.${kind}`);
                    return { key: kind, Icon: KIND_ICONS[kind], title, onPress: () => onQuery(title) };
                }),
            ];
        }
        return (index ? searchPlaces(index, query, near) : []).map(place => ({
            key: String(place.id),
            Icon: KIND_ICONS[place.kind],
            title: placeName(place, t, i18n.language),
            details: [...placeDetails(place, t, i18n.language), place.street].filter(Boolean).join(', '),
            distance: distance(place),
            onPress: () => onChoose(targetOfPlace(place, t, i18n.language)),
        }));
    }, [typed, index, query, near, hotel, onQuery, onChoose, t, i18n.language]);

    return (
        <FlatList
            data={rows}
            keyExtractor={row => row.key}
            keyboardShouldPersistTaps="handled"
            style={styles.list}
            contentContainerStyle={styles.content}
            renderItem={({ item: { Icon, title, details, distance, onPress }, index: i }) => (
                <TouchableOpacity style={[common.listRow, i > 0 && common.listRowDivider]} onPress={onPress} accessibilityRole="button">
                    <Icon size={20} color={theme.iconPrimary} />
                    <View style={common.flex1}>
                        <Text style={common.textStrong}>{title}</Text>
                        {!!details && <Text style={common.smallText}>{details}</Text>}
                    </View>
                    {!!distance && <Text style={[common.smallText, styles.distance]}>{distance}</Text>}
                </TouchableOpacity>
            )}
            ListEmptyComponent={index ? <Text style={[common.emptyStateText, styles.empty]}>{t('umrahMap.noMatch')}</Text> : null}
        />
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    list: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: theme.background,
    },
    content: {
        paddingBottom: SPACING.xl,
    },
    distance: {
        fontVariant: ['tabular-nums'],
    },
    empty: {
        padding: SPACING.xl,
        textAlign: 'center',
    },
});
