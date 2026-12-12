import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, FlatList, Linking, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { LoadingView } from '@/components/LoadingView';
import { SearchFilterPill } from '@/components/SearchFilterPill';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { isAdminUid } from '@/constants/admin';
import { Mosque, MosqueCoordSource, loadMosques, mosqueMapUrl } from '@/services/mosques';
import { SPACING, Theme } from '@/theme';

type Filter = MosqueCoordSource | 'all';
const FILTERS: Filter[] = ['all', 'osm', 'osm-yakın', 'mahalle', 'ilçe'];
const MAX_ROWS = 300;

const fold = (s: string) =>
    s.replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase()
        .replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ı/g, 'i').replace(/â/g, 'a').replace(/î/g, 'i').replace(/û/g, 'u');

export const MosquesScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { user, loading: authLoading } = useAuth();
    const isAdmin = isAdminUid(user?.uid);

    const [mosques, setMosques] = useState<Mosque[]>([]);
    const [index, setIndex] = useState<string[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState<Filter>('all');

    useEffect(() => {
        if (!isAdmin) return;
        loadMosques()
            .then(list => {
                setMosques(list);
                setIndex(list.map(m => fold(`${m.name} ${m.address} ${m.district} ${m.province}`)));
            })
            .catch(() => setError(true))
            .finally(() => setLoading(false));
    }, [isAdmin]);

    const counts = useMemo(() => {
        const c: Record<Filter, number> = { all: mosques.length, osm: 0, 'osm-yakın': 0, mahalle: 0, ilçe: 0 };
        for (const m of mosques) if (m.coordSource) c[m.coordSource]++;
        return c;
    }, [mosques]);

    const { rows, total } = useMemo(() => {
        const words = fold(query).split(/\s+/).filter(Boolean);
        const out: Mosque[] = [];
        let n = 0;
        for (let i = 0; i < mosques.length; i++) {
            const m = mosques[i];
            if (filter !== 'all' && m.coordSource !== filter) continue;
            if (words.some(w => !index[i].includes(w))) continue;
            n++;
            if (out.length < MAX_ROWS) out.push(m);
        }
        return { rows: out, total: n };
    }, [mosques, index, query, filter]);

    const renderItem = ({ item }: { item: Mosque }) => {
        const url = mosqueMapUrl(item);
        return (
            <TouchableOpacity
                style={[common.sectionCardCompact, common.mbSm]}
                disabled={!url}
                onPress={() => url && Linking.openURL(url)}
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

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('mosquesScreen.title')}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />
            {loading && isAdmin || authLoading ? (
                <LoadingView />
            ) : !isAdmin ? (
                <View style={common.emptyState}>
                    <Text style={common.emptyStateText}>{t('mosquesScreen.adminOnly')}</Text>
                </View>
            ) : error ? (
                <View style={common.emptyState}>
                    <Text style={common.emptyStateText}>{t('mosquesScreen.loadError')}</Text>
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
                    ListHeaderComponent={(
                        <View>
                            <TextInput
                                style={[common.input, common.mbMd]}
                                placeholder={t('mosquesScreen.search')}
                                placeholderTextColor={theme.textSecondary}
                                value={query}
                                onChangeText={setQuery}
                                autoCorrect={false}
                            />
                            <View style={[common.rowWrap, common.mbMd]}>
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
                    )}
                    ListEmptyComponent={<Text style={common.emptyStateText}>{t('mosquesScreen.empty')}</Text>}
                />
            )}
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme, _common: CommonStyles) => StyleSheet.create({
    content: {
        padding: SPACING.md,
        paddingBottom: SPACING.xl,
    },
    source: {
        color: theme.primary,
        marginLeft: SPACING.sm,
    },
});
