import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, FlatList, Linking, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { LeafletMap, MAP_AVAILABLE, MapMarker, MapPoint } from '@/components/LeafletMap';
import { LoadingView } from '@/components/LoadingView';
import { SearchFilterPill } from '@/components/SearchFilterPill';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { useRole } from '@/hooks/useRole';
import { useTestingTools } from '@/hooks/useTestingTools';
import { Mosque, MosqueCoordSource, loadMosques, mosqueMapUrl } from '@/services/mosques';
import { SPACING, Theme } from '@/theme';
import { externalLinkProps } from '@/navigation/webLinks';
import { guideTarget } from '@/services/guide';

type Filter = MosqueCoordSource | 'all';
const FILTERS: Filter[] = ['all', 'osm', 'overture', 'osm-yakın', 'mahalle', 'ilçe'];
const MAX_ROWS = 300;
const MAX_MARKERS = 400;
const TURKEY: MapPoint = { lat: 39, lng: 35 };

const fold = (s: string) =>
    s.replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase()
        .replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ı/g, 'i').replace(/â/g, 'a').replace(/î/g, 'i').replace(/û/g, 'u');

export const MosquesScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { loading: authLoading } = useAuth();
    const { isTester } = useRole();
    const { isTesting } = useTestingTools();
    const canOpen = isTester || !isTesting('mosques');

    const [mosques, setMosques] = useState<Mosque[]>([]);
    const [index, setIndex] = useState<string[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState<Filter>('all');
    const [mapMode, setMapMode] = useState(false);
    const [center, setCenter] = useState<MapPoint>(TURKEY);
    const [picked, setPicked] = useState<string | null>(null);

    useEffect(() => {
        if (!canOpen) return;
        loadMosques()
            .then(list => {
                setMosques(list);
                setIndex(list.map(m => fold(`${m.name} ${m.address} ${m.district} ${m.province}`)));
            })
            .catch(() => setError(true))
            .finally(() => setLoading(false));
    }, [canOpen]);

    const counts = useMemo(() => {
        const c: Record<Filter, number> = { all: mosques.length, osm: 0, overture: 0, 'osm-yakın': 0, mahalle: 0, ilçe: 0 };
        for (const m of mosques) if (m.coordSource) c[m.coordSource]++;
        return c;
    }, [mosques]);

    const matches = useMemo(() => {
        const words = fold(query).split(/\s+/).filter(Boolean);
        const out: Mosque[] = [];
        for (let i = 0; i < mosques.length; i++) {
            const m = mosques[i];
            if (filter !== 'all' && m.coordSource !== filter) continue;
            if (words.some(w => !index[i].includes(w))) continue;
            out.push(m);
        }
        return out;
    }, [mosques, index, query, filter]);
    const total = matches.length;
    const rows = useMemo(() => matches.slice(0, MAX_ROWS), [matches]);

    // Mosques sharing a coordinate (every mosque of a neighbourhood) are one marker; the nearest ones to the map's center are drawn
    const groups = useMemo(() => {
        if (!mapMode) return new Map<string, Mosque[]>();
        const k = Math.cos(center.lat * Math.PI / 180);
        const near = matches
            .filter(m => m.lat != null)
            .map(m => ({ m, d: (m.lat! - center.lat) ** 2 + ((m.lon! - center.lng) * k) ** 2 }))
            .sort((a, b) => a.d - b.d)
            .slice(0, MAX_MARKERS * 3);
        const g = new Map<string, Mosque[]>();
        for (const { m } of near) {
            const key = `${m.lat},${m.lon}`;
            if (!g.has(key) && g.size >= MAX_MARKERS) continue;
            g.set(key, [...(g.get(key) ?? []), m]);
        }
        return g;
    }, [matches, center, mapMode]);
    const markers = useMemo<MapMarker[]>(() => [...groups.entries()].map(([key, list]) => ({
        id: key,
        lat: list[0].lat!,
        lng: list[0].lon!,
        label: list.length === 1 ? list[0].name : t('mosquesScreen.mosquesAt', { count: list.length }),
        selected: key === picked,
    })), [groups, picked, t]);
    const pickedList = picked ? groups.get(picked) ?? [] : [];

    const renderItem = ({ item }: { item: Mosque }) => {
        const url = mosqueMapUrl(item);
        return (
            <TouchableOpacity
                style={[common.sectionCardCompact, common.mbSm]}
                disabled={!url}
                onPress={() => url && Linking.openURL(url)} {...externalLinkProps(url)}
                activeOpacity={0.7}
            >
                <View style={common.rowBetween}>
                    <Text style={[common.text, common.flex1]} numberOfLines={2}>{item.name}</Text>
                    <Text style={[common.badgeText, styles.source]}>{item.coordSource ?? '–'}</Text>
                </View>
                <Text style={common.smallText} numberOfLines={2}>{item.address}</Text>
                {item.lat != null && <Text style={common.smallText}>{item.lat}, {item.lon}</Text>}
            </TouchableOpacity>
        );
    };

    const controls = (

                        <View>
                            <TextInput
                                style={[common.input, common.mbMd]}
                                placeholder={t('mosquesScreen.search')}
                                placeholderTextColor={theme.textSecondary}
                                value={query}
                                onChangeText={setQuery}
                                autoCorrect={false}
                            />
                            <View ref={guideTarget('mosques-filters')} collapsable={false} style={[common.rowWrap, common.mbMd]}>
                                {MAP_AVAILABLE && (
                                    <SearchFilterPill
                                        label={t(mapMode ? 'mosquesScreen.list' : 'mosquesScreen.map')}
                                        selected={mapMode}
                                        onPress={() => setMapMode(v => !v)}
                                    />
                                )}
                                {FILTERS.map(f => (
                                    <SearchFilterPill
                                        key={f}
                                        label={`${f === 'all' ? t('mosquesScreen.all') : f} (${counts[f]})`}
                                        selected={filter === f}
                                        onPress={() => setFilter(f)}
                                    />
                                ))}
                            </View>
                            <Text style={[common.smallText, common.mbSm]}>
                                {total > MAX_ROWS ? t('mosquesScreen.shown', { shown: MAX_ROWS, total }) : String(total)}
                            </Text>
                        </View>
                    
    );

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('mosquesScreen.title')}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />
            {loading && canOpen || authLoading ? (
                <LoadingView />
            ) : !canOpen ? (
                <View style={common.emptyState}>
                    <Text style={common.emptyStateText}>{t('testing.testersOnly')}</Text>
                </View>
            ) : error ? (
                <View style={common.emptyState}>
                    <Text style={common.emptyStateText}>{t('mosquesScreen.loadError')}</Text>
                </View>
            ) : (
                <>
                    {mapMode ? (
                        <View style={styles.mapScreen}>
                            <View style={styles.mapControls}>{controls}</View>
                            <LeafletMap
                                center={center}
                                zoom={6}
                                picking
                                markers={markers}
                                onPick={p => setCenter(p)}
                                onMarkerPress={setPicked}
                                style={common.flex1}
                            />
                            {pickedList.length > 0 && (
                                <FlatList
                                    style={styles.pickedList}
                                    data={pickedList}
                                    keyExtractor={(m, i) => `${m.name}|${i}`}
                                    renderItem={renderItem}
                                    contentContainerStyle={styles.content}
                                />
                            )}
                        </View>
                    ) : (
                <FlatList
                    style={common.flex1}
                    contentContainerStyle={styles.content}
                    data={rows}
                    keyExtractor={(m, i) => `${m.province}|${m.district}|${m.name}|${i}`}
                    renderItem={renderItem}
                    keyboardShouldPersistTaps="handled"
                    initialNumToRender={20}
                    ListHeaderComponent={<View>{controls}</View>}
                    ListEmptyComponent={<Text style={common.emptyStateText}>{t('mosquesScreen.empty')}</Text>}
                />
                    )}
                </>
            )}
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme, _common: CommonStyles) => StyleSheet.create({
    content: {
        padding: SPACING.md,
        paddingBottom: SPACING.xl,
    },
    mapScreen: {
        flex: 1,
    },
    mapControls: {
        padding: SPACING.md,
        paddingBottom: 0,
    },
    pickedList: {
        maxHeight: 220,
    },
    source: {
        color: theme.primary,
        marginLeft: SPACING.sm,
    },
});
