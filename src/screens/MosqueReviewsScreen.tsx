import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, Linking, Platform, StyleSheet } from 'react-native';
import * as Location from 'expo-location';
import { FlatList } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { LoadingView } from '@/components/LoadingView';
import { MOSQUE_FEATURE_ICONS } from '@/components/MosqueFeatureGrid';
import { LocateButton } from '@/components/LocateButton';
import { PlaceListRow } from '@/components/PlaceListRow';
import { MAP_AVAILABLE, MapPoint, LeafletMap } from '@/components/LeafletMap';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import {
    EMPTY_MOSQUE_STATS, fetchMosqueStats, MOSQUE_FEATURES, mosqueDocId, mosqueFeatureVerdict, mosqueOverallAverage, MosqueStats,
} from '@/services/mosqueReviews';
import { fetchNearbyMosques, formatDistance, getCurrentPoint, NearbyMosque, PositionUnavailableError } from '@/services/places';
import { SPACING, Theme } from '@/theme';
import { guideTarget } from '@/services/guide';

type View_ = 'list' | 'map';

/** Mosques within this radius are listed */
const NEARBY_RADIUS_M = 3000;
const MAX_MOSQUES = 80;

/** Wider than this a row's name and score drift too far apart to read as one line */
const MAX_WIDTH = 720;

type Item = NearbyMosque & { id: string; stats: MosqueStats };

/** Mosques near the user (from OpenStreetMap) with their review scores, as a list or on a map */
export const MosqueReviewsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
    const { t, i18n } = useTranslation();
    const { common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const locale = i18n.language === 'en' ? 'en-US' : 'tr-TR';

    const [here, setHere] = useState<MapPoint | null>(null);
    const [items, setItems] = useState<Item[]>([]);
    const [loading, setLoading] = useState(true);
    const [denied, setDenied] = useState(false);
    // Permission refused for good: asking again does nothing, only the system settings can grant it
    const [blocked, setBlocked] = useState(false);
    const [error, setError] = useState<'locationUnavailable' | 'loadError' | null>(null);
    const [view, setView] = useState<View_>('list');
    const [recenter, setRecenter] = useState(0);

    const fetchItems = async (point: MapPoint): Promise<Item[]> => {
        const mosques = await fetchNearbyMosques(point, NEARBY_RADIUS_M, MAX_MOSQUES);
        const stats = await fetchMosqueStats(mosques.map(m => mosqueDocId(m.osmId)));
        return mosques.map(m => {
            const id = mosqueDocId(m.osmId);
            return { ...m, id, stats: stats[id] ?? EMPTY_MOSQUE_STATS };
        });
    };

    const load = useCallback(async () => {
        setLoading(true);
        setDenied(false);
        setError(null);
        try {
            const point = await getCurrentPoint();
            if (!point) {
                const permission = await Location.getForegroundPermissionsAsync().catch(() => null);
                setBlocked(Platform.OS !== 'web' && permission?.canAskAgain === false);
                setDenied(true);
                return;
            }
            setHere(point);
            setItems(await fetchItems(point));
        } catch (e) {
            console.error('Error loading mosques:', e);
            setError(e instanceof PositionUnavailableError ? 'locationUnavailable' : 'loadError');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    // Coming back from a mosque after rating it: refresh the scores quietly, keeping the list on screen
    const itemsRef = useRef(items);
    itemsRef.current = items;
    useEffect(() => {
        return navigation.addListener?.('focus', async () => {
            const current = itemsRef.current;
            if (!current.length) return;
            try {
                const stats = await fetchMosqueStats(current.map(m => m.id));
                setItems(list => list.map(m => ({ ...m, stats: stats[m.id] ?? EMPTY_MOSQUE_STATS })));
            } catch (e) {
                console.error('Error refreshing mosque scores:', e);
            }
        });
    }, [navigation]);

    const openDetail = (item: NearbyMosque) =>
        navigation.navigate('MosqueReviewDetail', { mosqueId: mosqueDocId(item.osmId), mosque: { name: item.name, lat: item.lat, lng: item.lng } });

    const locate = async () => {
        const point = await getCurrentPoint(true).catch(() => null);
        if (!point) return false;
        setHere(point);
        setRecenter(n => n + 1);
        return true;
    };

    const markers = useMemo(() => items.map(item => ({ id: item.id, lat: item.lat, lng: item.lng, label: item.name })), [items]);

    const toolbar = MAP_AVAILABLE && (
        <View style={styles.toolbar}>
            <View ref={guideTarget('mosque-reviews-view')} collapsable={false} style={common.segmented} accessibilityRole="radiogroup">
                {(['list', 'map'] as View_[]).map(option => {
                    const selected = view === option;
                    return (
                        <TouchableOpacity
                            key={option}
                            style={[common.segment, styles.segment, selected && common.segmentActive]}
                            onPress={() => setView(option)}
                            accessibilityRole="radio"
                            aria-checked={selected}
                        >
                            <Text style={[common.segmentText, selected && common.segmentTextActive]}>{t(`mosqueReviews.${option}`)}</Text>
                            {selected && <View style={common.segmentGilding} />}
                        </TouchableOpacity>
                    );
                })}
            </View>
        </View>
    );

    const renderRow = (item: Item, index: number) => {
        const distance = formatDistance(item.distanceM, locale);
        const average = mosqueOverallAverage(item.stats);
        const features = MOSQUE_FEATURES.filter(feature => mosqueFeatureVerdict(item.stats, feature) === true);
        const rating = item.stats.count
            ? `${t('mosqueReviews.ratingValue', { value: average.toLocaleString(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 }) })}, ${t('mosqueReviews.ratingCount', { count: item.stats.count })}`
            : t('mosqueReviews.noRatings');
        const label = [item.name, distance, rating, ...features.map(f => t(`mosqueReviews.features.${f}`))].join(', ');
        const row = (
            <PlaceListRow
                name={item.name}
                distance={distance}
                average={average}
                count={item.stats.count}
                locale={locale}
                featureIcons={features.map(f => MOSQUE_FEATURE_ICONS[f])}
                accessibilityLabel={label}
                onPress={() => openDetail(item)}
                style={[common.listCardCell, index === 0 && common.listCardCellFirst, index === items.length - 1 && common.listCardCellLast]}
            />
        );
        return index === 0 ? <View ref={guideTarget('mosque-reviews-row')} collapsable={false}>{row}</View> : row;
    };

    const ready = !denied && !error && !loading;

    let body: React.ReactNode;
    if (loading) {
        body = <LoadingView />;
    } else if (denied || error) {
        body = (
            <View style={common.emptyState}>
                <Text style={[common.emptyStateText, common.mbMd]}>{t(denied ? 'mosqueReviews.locationDenied' : `mosqueReviews.${error}`)}</Text>
                <AppButton
                    title={t(denied && blocked ? 'mosqueReviews.openSettings' : 'mosqueReviews.retry')}
                    onPress={denied && blocked ? () => Linking.openSettings() : load}
                    variant="outline"
                />
            </View>
        );
    } else if (view === 'map' && here) {
        body = (
            <View style={common.flex1}>
                <LeafletMap
                    center={here}
                    recenter={recenter}
                    zoom={14}
                    user={here}
                    markers={markers}
                    onMarkerPress={id => {
                        const item = items.find(m => m.id === id);
                        if (item) openDetail(item);
                    }}
                    style={common.flex1}
                />
                <LocateButton onLocate={locate} style={styles.locate} />
            </View>
        );
    } else {
        body = (
            <FlatList
                keepPlace="visit"
                data={items}
                keyExtractor={item => item.id}
                contentContainerStyle={[common.listContent, styles.list]}
                renderItem={({ item, index }) => renderRow(item, index)}
                ListEmptyComponent={
                    <View style={common.emptyState}>
                        <Text style={common.emptyStateText}>{t('mosqueReviews.empty')}</Text>
                    </View>
                }
            />
        );
    }

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('mosqueReviews.title')}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />
            {ready && toolbar}
            {body}
        </SafeAreaView>
    );
};

const createStyles = (_theme: Theme, _common: CommonStyles) =>
    StyleSheet.create({
        toolbar: {
            width: '100%',
            maxWidth: MAX_WIDTH,
            alignSelf: 'center',
            paddingHorizontal: SPACING.lg,
            paddingVertical: SPACING.sm,
        },
        segment: {
            minHeight: 44,
        },
        locate: {
            top: SPACING.md,
            right: SPACING.md,
        },
        list: {
            width: '100%',
            maxWidth: MAX_WIDTH,
            alignSelf: 'center',
            paddingTop: SPACING.sm,
        },
    });
