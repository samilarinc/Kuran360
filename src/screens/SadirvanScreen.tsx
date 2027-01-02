import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Alert, Linking, Platform, ScrollView, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { FlatList } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowDownUp, Plus, Search, Star, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { ChoiceWord } from '@/components/ChoiceWord';
import { LoadingView } from '@/components/LoadingView';
import { LocateButton } from '@/components/LocateButton';
import { SelectBox } from '@/components/SelectBox';
import { SadirvanAddModal } from '@/components/SadirvanAddModal';
import { FEATURE_ICONS, SadirvanListRow } from '@/components/SadirvanListRow';
import { MAP_AVAILABLE, MapFit, MapPoint, LeafletMap } from '@/components/LeafletMap';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { acceptCommunityRules, getBlockedUsers, hasAcceptedCommunityRules } from '@/services/moderation';
import { distanceM, Feature, FEATURES, fetchAllSadirvans, getCurrentPoint, Sadirvan } from '@/services/sadirvan';
import { filterSadirvans, isFiltering, NO_FILTER, SadirvanSort, scoresWomen, sortSadirvans } from '@/utils/sadirvanFilter';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';
import { guideTarget } from '@/services/guide';

type View_ = 'list' | 'map';
type Item = Sadirvan & { distanceM: number | null };
type Row = { key: string; title: string; first: boolean; empty: boolean } | { key: string; item: Item; first: boolean; last: boolean };

/** The distances to choose "nearby" from, in km */
const RADII = ['1', '3', '5', '10', '25', '50', '100'];
const DEFAULT_RADIUS = '10';
const RADIUS_KEY = 'sadirvan.nearbyKm';

/** Where the map opens without the user's position */
const TURKEY: MapPoint = { lat: 39, lng: 35 };
const TURKEY_ZOOM = 5;
const NEARBY_ZOOM = 14;

const fetchVisible = async (here: MapPoint | null): Promise<Item[]> => {
    const [found, blocked] = await Promise.all([fetchAllSadirvans(here), getBlockedUsers()]);
    return found.filter(item => !blocked.includes(item.authorKey));
};

interface SadirvanScreenProps {
    navigation: any;
}

/** Every şadırvan, the nearest first, as a list or on a map, with filters; and adding a new one */
export const SadirvanScreen: React.FC<SadirvanScreenProps> = ({ navigation }) => {
    const { t, i18n } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { user } = useAuth();
    const locale = i18n.language === 'en' ? 'en-US' : 'tr-TR';

    const [here, setHere] = useState<MapPoint | null>(null);
    const [items, setItems] = useState<Item[]>([]);
    const [loading, setLoading] = useState(true);
    const [denied, setDenied] = useState(false);
    // Permission refused for good: asking again does nothing, only the system settings can grant it
    const [blocked, setBlocked] = useState(false);
    const [error, setError] = useState(false);
    const [view, setView] = useState<View_>('list');
    const [adding, setAdding] = useState(false);
    // Bumped by the locate button so the map recenters even when the position didn't change
    const [recenter, setRecenter] = useState(0);
    const [filter, setFilter] = useState(NO_FILTER);
    const [sort, setSort] = useState<SadirvanSort>('distance');
    const [radius, setRadius] = useState(DEFAULT_RADIUS);
    useEffect(() => {
        AsyncStorage.getItem(RADIUS_KEY).then(saved => { if (saved && RADII.includes(saved)) setRadius(saved); }, () => { });
    }, []);
    const changeRadius = (next: string) => {
        setRadius(next);
        AsyncStorage.setItem(RADIUS_KEY, next).catch(() => { });
    };
    const nearbyM = Number(radius) * 1000;
    const [fit, setFit] = useState<MapFit | undefined>();

    const load = useCallback(async () => {
        setLoading(true);
        setDenied(false);
        setError(false);
        try {
            // Without a position everything is still listed, only not by distance
            const point = await getCurrentPoint().catch(() => null);
            if (!point) {
                const permission = await Location.getForegroundPermissionsAsync().catch(() => null);
                setBlocked(Platform.OS !== 'web' && permission?.canAskAgain === false);
                setDenied(true);
            }
            setHere(point);
            setItems(await fetchVisible(point));
        } catch (e) {
            console.error('Error loading şadırvans:', e);
            setError(true);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    // Coming back from the detail page (deleted, added or rated): refetch quietly, keeping the list on screen
    const loaded = useRef(false);
    useEffect(() => {
        if (!loading && !error) loaded.current = true;
    }, [loading, error]);
    useEffect(() => {
        return navigation.addListener?.('focus', async () => {
            if (!loaded.current) return;
            try {
                const point = await getCurrentPoint().catch(() => null);
                const found = await fetchVisible(point);
                setHere(point);
                setDenied(!point);
                setItems(found);
            } catch (e) {
                console.error('Error refreshing şadırvans:', e);
            }
        });
    }, [navigation]);

    const openDetail = (id: string, rate = false) => navigation.navigate('SadirvanDetail', { sadirvanId: id, rate });

    const locate = async () => {
        const point = await getCurrentPoint(true).catch(() => null);
        if (!point) return false;
        setHere(point);
        setDenied(false);
        setItems(current => current.map(item => ({ ...item, distanceM: distanceM(point, item) })));
        setRecenter(n => n + 1);
        return true;
    };

    const startAdding = async () => {
        if (!user) {
            Alert.alert(t('sadirvan.add'), t('sadirvan.signInRequired'), [
                { text: t('sadirvan.cancel'), style: 'cancel' },
                { text: t('sadirvan.signIn'), onPress: () => navigation.navigate('Profile') },
            ]);
            return;
        }
        if (await hasAcceptedCommunityRules()) {
            setAdding(true);
            return;
        }
        Alert.alert(t('moderation.rulesTitle'), t('moderation.rulesMessage'), [
            { text: t('sadirvan.cancel'), style: 'cancel' },
            { text: t('moderation.rulesAccept'), onPress: () => acceptCommunityRules().finally(() => setAdding(true)) },
        ]);
    };

    const filtering = isFiltering(filter);
    const shown = useMemo(() => sortSadirvans(filterSadirvans(items, filter), sort, scoresWomen(filter)), [items, filter, sort]);
    const markers = useMemo(() => shown.map(item => ({ id: item.id, lat: item.lat, lng: item.lng, label: item.name })), [shown]);

    // Split into the ones nearby and the rest; without a position it is one card. The first title's line holds the
    // distance and the sort button, so "nearby" stays even with nothing in it
    const rows = useMemo(() => {
        const group = (list: Item[]): Row[] => list.map((item, i) => ({ key: item.id, item, first: i === 0, last: i === list.length - 1 }));
        const groups = !here
            ? [{ key: 'all', list: shown }]
            : [
                { key: 'near', list: shown.filter(item => item.distanceM !== null && item.distanceM <= nearbyM) },
                { key: 'far', list: shown.filter(item => item.distanceM === null || item.distanceM > nearbyM) },
            ];
        if (shown.length === 0) return [];
        return groups.filter(({ list }, i) => i === 0 || list.length > 0).flatMap(({ key, list }, i): Row[] => [
            { key, title: t(`sadirvan.${key}`), first: i === 0, empty: list.length === 0 },
            ...group(list),
        ]);
    }, [shown, here, nearbyM, t]);

    const toggleFeature = (feature: Feature) => setFilter(current => ({
        ...current,
        features: current.features.includes(feature) ? current.features.filter(f => f !== feature) : [...current.features, feature],
    }));

    const showOnMap = (points: MapPoint[]) => {
        if (points.length) setFit(current => ({ points, maxZoom: NEARBY_ZOOM, turn: (current?.turn ?? 0) + 1 }));
    };
    const changeView = (next: View_) => {
        setView(next);
        if (next !== 'map') return;
        // With nothing around the user an empty map would open: take in the nearest one too, or everything without a position
        const nearest = sortSadirvans(shown, 'distance')[0];
        if (!here) showOnMap(shown);
        else if (nearest?.distanceM != null && nearest.distanceM > nearbyM) showOnMap([here, nearest]);
        else setFit(undefined);
    };

    const toolbar = MAP_AVAILABLE && (
        <View ref={guideTarget('sadirvan-view')} collapsable={false} style={[common.segmented, styles.toolbar]} accessibilityRole="radiogroup">
            {(['list', 'map'] as View_[]).map(option => {
                const selected = view === option;
                return (
                    <TouchableOpacity
                        key={option}
                        style={[common.segment, selected && common.segmentActive]}
                        onPress={() => changeView(option)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                    >
                        <Text style={[common.segmentText, selected && common.segmentTextActive]}>{t(`sadirvan.${option}`)}</Text>
                        {selected && <View style={common.segmentGilding} />}
                    </TouchableOpacity>
                );
            })}
        </View>
    );

    const filters = (
        <View ref={guideTarget('sadirvan-filters')} collapsable={false} style={styles.filters}>
            <View style={[common.pickerSearchInputContainer, styles.search]}>
                <Search size={18} color={theme.textSecondary} />
                <TextInput
                    style={common.pickerSearchInput}
                    value={filter.query}
                    onChangeText={query => setFilter(current => ({ ...current, query }))}
                    placeholder={t('sadirvan.search')}
                    placeholderTextColor={theme.textSecondary}
                    accessibilityLabel={t('sadirvan.search')}
                    autoCorrect={false}
                    returnKeyType="search"
                />
                {!!filter.query && (
                    <TouchableOpacity
                        onPress={() => setFilter(current => ({ ...current, query: '' }))}
                        hitSlop={12}
                        accessibilityRole="button"
                        accessibilityLabel={t('sadirvan.clearSearch')}
                    >
                        <X size={18} color={theme.textSecondary} />
                    </TouchableOpacity>
                )}
            </View>
            <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                style={styles.chipStrip}
                contentContainerStyle={styles.chips}
            >
                {FEATURES.map(feature => (
                    <ChoiceWord
                        role="checkbox"
                        key={feature}
                        label={t(`sadirvan.filters.${feature}`)}
                        icon={FEATURE_ICONS[feature]}
                        selected={filter.features.includes(feature)}
                        onPress={() => toggleFeature(feature)}
                    />
                ))}
                <ChoiceWord
                        role="checkbox"
                    label={t('sadirvan.filters.goodRating')}
                    icon={Star}
                    selected={filter.goodRating}
                    onPress={() => setFilter(current => ({ ...current, goodRating: !current.goodRating }))}
                />
            </ScrollView>
        </View>
    );

    const ready = !error && !loading;

    let body: React.ReactNode;
    if (loading) {
        body = <LoadingView />;
    } else if (error) {
        body = (
            <View style={common.emptyState}>
                <Text style={[common.emptyStateText, common.mbMd]}>{t('sadirvan.loadError')}</Text>
                <AppButton title={t('sadirvan.retry')} onPress={load} variant="outline" />
            </View>
        );
    } else if (view === 'map') {
        body = (
            <View style={common.flex1}>
                <LeafletMap
                    center={here ?? TURKEY}
                    recenter={recenter}
                    zoom={here ? NEARBY_ZOOM : TURKEY_ZOOM}
                    fit={fit}
                    user={here}
                    markers={markers}
                    onMarkerPress={id => openDetail(id)}
                    style={common.flex1}
                />
                <LocateButton onLocate={locate} style={styles.locate} />
                {items.length > 0 && (
                    <TouchableOpacity
                        style={styles.showAll}
                        onPress={() => showOnMap(shown)}
                        disabled={shown.length === 0}
                        accessibilityRole="button"
                    >
                        <Text style={styles.showAllText}>{t(shown.length ? 'sadirvan.showAll' : 'sadirvan.noMatch')}</Text>
                    </TouchableOpacity>
                )}
            </View>
        );
    } else {
        body = (
            <FlatList
                keepPlace="visit"
                data={rows}
                keyExtractor={row => row.key}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={[common.listContent, common.fabClearance, styles.list]}
                ListHeaderComponent={
                    denied ? (
                            <View style={[common.rowBetween, common.gapSm, common.mbSm]}>
                                <Text style={[common.smallText, common.flex1]}>{t('sadirvan.locationDenied')}</Text>
                                <TouchableOpacity onPress={blocked ? () => Linking.openSettings() : load} hitSlop={12} accessibilityRole="button">
                                    <Text style={styles.link}>{t(blocked ? 'sadirvan.openSettings' : 'sadirvan.retry')}</Text>
                                </TouchableOpacity>
                            </View>
                    ) : null
                }
                renderItem={({ item: row }) => ('title' in row ? (
                    <>
                        <View
                            ref={row.first ? guideTarget('sadirvan-sort') : undefined}
                            collapsable={row.first ? false : undefined}
                            style={[common.rowBetween, styles.groupTitle, !row.first && styles.laterGroup]}
                        >
                            <View style={[common.row, common.gapSm]}>
                                <Text style={common.sectionLabel} accessibilityRole="header">{row.title}</Text>
                                {row.key === 'near' && (
                                    <SelectBox
                                        style={styles.radius}
                                        options={RADII.map(value => ({ value, label: `${value} km` }))}
                                        value={radius}
                                        onChange={changeRadius}
                                    />
                                )}
                            </View>
                            {row.first && shown.length > 1 && (
                                <TouchableOpacity
                                    style={styles.sort}
                                    onPress={() => setSort(current => (current === 'distance' ? 'rating' : 'distance'))}
                                    hitSlop={12}
                                    accessibilityRole="button"
                                >
                                    <ArrowDownUp size={14} color={theme.iconPrimary} />
                                    <Text style={styles.link}>{t(sort === 'rating' ? 'sadirvan.sort.rating' : here ? 'sadirvan.sort.distance' : 'sadirvan.sort.name')}</Text>
                                </TouchableOpacity>
                            )}
                        </View>
                        {row.empty && <Text style={[common.smallText, common.mbSm]}>{t('sadirvan.nearEmpty')}</Text>}
                    </>
                ) : (
                    <SadirvanListRow
                        item={row.item}
                        locale={locale}
                        women={scoresWomen(filter)}
                        onPress={() => openDetail(row.item.id)}
                        style={[common.listCardCell, row.first && common.listCardCellFirst, row.last && common.listCardCellLast]}
                    />
                ))}
                ListEmptyComponent={
                    <View style={common.emptyState}>
                        <Text style={[common.emptyStateText, common.mbMd]}>{t(filtering ? 'sadirvan.noMatch' : 'sadirvan.empty')}</Text>
                        {filtering && <AppButton title={t('sadirvan.clearFilters')} onPress={() => setFilter(NO_FILTER)} variant="outline" />}
                    </View>
                }
            />
        );
    }

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('sadirvan.title')}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />
            {ready && toolbar}
            {ready && items.length > 0 && filters}
            {body}
            {ready && here && (
                <TouchableOpacity
                    ref={guideTarget('sadirvan-add')}
                    style={[common.fab, view === 'map' && styles.fabOverMap]}
                    onPress={startAdding}
                    accessibilityRole="button"
                    accessibilityLabel={t('sadirvan.add')}
                >
                    <Plus size={20} color={theme.featuredIcon} />
                    <Text style={common.fabText}>{t('sadirvan.add')}</Text>
                </TouchableOpacity>
            )}
            {user && here && (
                <SadirvanAddModal
                    visible={adding}
                    uid={user.uid}
                    start={here}
                    onClose={() => setAdding(false)}
                    onAdded={id => {
                        setAdding(false);
                        openDetail(id, true);
                    }}
                    onOpenExisting={id => {
                        setAdding(false);
                        openDetail(id);
                    }}
                />
            )}
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme, _common: CommonStyles) =>
    StyleSheet.create({
        toolbar: {
            marginHorizontal: SPACING.lg,
            marginVertical: SPACING.sm,
            alignSelf: 'stretch',
        },
        // Top right of the map: clear of the switch above and the add button below
        locate: {
            top: SPACING.md,
            right: SPACING.md,
        },
        // Clear of the map's attribution line in the bottom corner
        fabOverMap: {
            bottom: SPACING.xl,
        },
        filters: {
            gap: SPACING.sm,
            paddingBottom: SPACING.sm,
        },
        search: {
            gap: SPACING.sm,
            minHeight: 44,
            marginHorizontal: SPACING.lg,
            borderRadius: RADIUS.md,
            backgroundColor: theme.cardBackground,
        },
        // Scrolls under the screen's edges
        chipStrip: {
            flexGrow: 0,
        },
        chips: {
            gap: SPACING.lg,
            paddingHorizontal: SPACING.lg,
        },
        sort: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.xs,
        },
        link: {
            fontSize: FONT_SIZES.small,
            fontWeight: '600',
            color: theme.iconPrimary,
        },
        groupTitle: {
            marginBottom: SPACING.xs,
        },
        radius: {
            width: 132,
        },
        laterGroup: {
            marginTop: SPACING.md,
        },
        showAll: {
            position: 'absolute',
            top: SPACING.md,
            left: SPACING.md,
            height: 44,
            justifyContent: 'center',
            paddingHorizontal: SPACING.md,
            borderRadius: 22,
            borderWidth: 1,
            borderColor: theme.border,
            backgroundColor: theme.cardBackground,
        },
        showAllText: {
            fontSize: FONT_SIZES.small,
            fontWeight: '600',
            color: theme.text,
        },
        // Close under the filters
        list: {
            paddingTop: SPACING.sm,
        },
    });
