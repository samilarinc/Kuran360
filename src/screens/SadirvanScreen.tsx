import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, Alert, Linking, Platform, StyleSheet } from 'react-native';
import * as Location from 'expo-location';
import { FlatList } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Plus } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { LoadingView } from '@/components/LoadingView';
import { LocateButton } from '@/components/LocateButton';
import { SadirvanAddModal } from '@/components/SadirvanAddModal';
import { SadirvanListRow } from '@/components/SadirvanListRow';
import { MAP_AVAILABLE, MapPoint, LeafletMap } from '@/components/LeafletMap';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { acceptCommunityRules, getBlockedUsers, hasAcceptedCommunityRules } from '@/services/moderation';
import { fetchNearby, getCurrentPoint, Sadirvan } from '@/services/sadirvan';
import { RADIUS, SPACING, Theme } from '@/theme';

type View_ = 'list' | 'map';

interface SadirvanScreenProps {
    navigation: any;
}

/** Şadırvans near the user, as a list or on a map, and adding a new one */
export const SadirvanScreen: React.FC<SadirvanScreenProps> = ({ navigation }) => {
    const { t, i18n } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { user } = useAuth();
    const locale = i18n.language === 'en' ? 'en-US' : 'tr-TR';

    const [here, setHere] = useState<MapPoint | null>(null);
    const [items, setItems] = useState<(Sadirvan & { distanceM: number })[]>([]);
    const [loading, setLoading] = useState(true);
    const [denied, setDenied] = useState(false);
    // Permission refused for good: asking again does nothing, only the system settings can grant it
    const [blocked, setBlocked] = useState(false);
    const [error, setError] = useState(false);
    const [view, setView] = useState<View_>('list');
    const [adding, setAdding] = useState(false);
    // Bumped by the locate button so the map recenters even when the position didn't change
    const [recenter, setRecenter] = useState(0);

    const load = useCallback(async () => {
        setLoading(true);
        setDenied(false);
        setError(false);
        try {
            const point = await getCurrentPoint();
            if (!point) {
                const permission = await Location.getForegroundPermissionsAsync().catch(() => null);
                setBlocked(Platform.OS !== 'web' && permission?.canAskAgain === false);
                setDenied(true);
                return;
            }
            setHere(point);
            const [found, blocked] = await Promise.all([fetchNearby(point), getBlockedUsers()]);
            setItems(found.filter(item => !blocked.includes(item.creatorId)));
        } catch (e) {
            console.error('Error loading şadırvans:', e);
            setError(true);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    // Coming back from the detail page (deleted, added or rated): refetch quietly, keeping the list on screen
    const loaded = useRef(false);
    useEffect(() => {
        if (!loading && !denied && !error) loaded.current = true;
    }, [loading, denied, error]);
    useEffect(() => {
        return navigation.addListener?.('focus', async () => {
            if (!loaded.current) return;
            try {
                const point = await getCurrentPoint();
                if (!point) return;
                const [found, blocked] = await Promise.all([fetchNearby(point), getBlockedUsers()]);
                setHere(point);
                setItems(found.filter(item => !blocked.includes(item.creatorId)));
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

    const markers = useMemo(() => items.map(item => ({ id: item.id, lat: item.lat, lng: item.lng, label: item.name })), [items]);

    // Only the list / map switch; adding is the floating button
    const toolbar = MAP_AVAILABLE && (
        <View style={[common.segmented, styles.toolbar]} accessibilityRole="radiogroup">
            {(['list', 'map'] as View_[]).map(option => {
                const selected = view === option;
                return (
                    <TouchableOpacity
                        key={option}
                        style={[common.segment, selected && common.segmentActive]}
                        onPress={() => setView(option)}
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

    const ready = !denied && !error && !loading;

    let body: React.ReactNode;
    if (loading) {
        body = <LoadingView />;
    } else if (denied || error) {
        body = (
            <View style={common.emptyState}>
                <Text style={[common.emptyStateText, common.mbMd]}>{t(denied ? 'sadirvan.locationDenied' : 'sadirvan.loadError')}</Text>
                <AppButton
                    title={t(denied && blocked ? 'sadirvan.openSettings' : 'sadirvan.retry')}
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
                    onMarkerPress={id => openDetail(id)}
                    style={common.flex1}
                />
                <LocateButton onLocate={locate} style={styles.locate} />
            </View>
        );
    } else {
        body = (
            <FlatList
                data={items}
                keyExtractor={item => item.id}
                contentContainerStyle={[common.listContent, common.fabClearance, styles.list]}
                renderItem={({ item, index }) => (
                    <SadirvanListRow
                        item={item}
                        locale={locale}
                        onPress={() => openDetail(item.id)}
                        style={[styles.cell, index === 0 && styles.cellFirst, index === items.length - 1 && styles.cellLast]}
                    />
                )}
                ListEmptyComponent={
                    <View style={common.emptyState}>
                        <Text style={common.emptyStateText}>{t('sadirvan.empty')}</Text>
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
            {body}
            {ready && here && (
                <TouchableOpacity
                    style={[common.fab, view === 'map' && styles.fabOverMap]}
                    onPress={startAdding}
                    accessibilityRole="button"
                    accessibilityLabel={t('sadirvan.add')}
                >
                    <Plus size={20} color={theme.headerText} />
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
        // Close under the list / map switch
        list: {
            paddingTop: SPACING.sm,
        },
        // The rows read as one card: side borders on every row, hairlines between them, the card's ends on the first and last
        cell: {
            backgroundColor: theme.cardBackground,
            borderColor: theme.border,
            borderLeftWidth: 1,
            borderRightWidth: 1,
            borderTopWidth: StyleSheet.hairlineWidth,
        },
        cellFirst: {
            borderTopWidth: 1,
            borderTopLeftRadius: RADIUS.lg,
            borderTopRightRadius: RADIUS.lg,
        },
        cellLast: {
            borderBottomWidth: 1,
            borderBottomLeftRadius: RADIUS.lg,
            borderBottomRightRadius: RADIUS.lg,
        },
    });
