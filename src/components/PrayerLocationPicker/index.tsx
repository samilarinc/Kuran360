import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, View, Text, Modal, TouchableOpacity, StyleSheet } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { SearchInput } from '@/components/SearchInput';
import { externalLinkProps } from '@/navigation/webLinks';
import { PlaceMatch, searchPlaces, searchTurkishPlaces } from '@/services/prayerPlace';
import type { PrayerLocation } from '@/services/prayerTimes';
import { CITY_SOURCE } from '@/services/worldCities';
import { RADIUS, SPACING, Theme } from '@/theme';
import { formatLocationName, placeNames } from '@/utils/placeNames';

interface PrayerLocationPickerProps {
    currentId: string;
    onSelect: (location: PrayerLocation) => void;
    onClose: () => void;
}

/** The world is searched from this many letters on: its list is a download of over a megabyte the first time */
const WORLD_FROM_LETTERS = 2;
const TYPING_PAUSE_MS = 250;
/** With the list on the device the answer comes sooner than this, and nothing needs saying */
const SLOW_AFTER_MS = 200;

interface WorldSearch {
    /** What `places` are for; null before the first answer */
    term: string | null;
    places: PlaceMatch[];
    state: 'ready' | 'loading' | 'failed';
}

const NO_WORLD: WorldSearch = { term: null, places: [], state: 'ready' };

const useWorldPlaces = (term: string, language: string) => {
    const [world, setWorld] = useState(NO_WORLD);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        if (term.length < WORLD_FROM_LETTERS) {
            setWorld(NO_WORLD);
            return;
        }
        let cancelled = false;
        let slow: ReturnType<typeof setTimeout> | undefined;
        const search = setTimeout(() => {
            slow = setTimeout(() => setWorld(current => ({ ...current, state: 'loading' })), SLOW_AFTER_MS);
            searchPlaces(term, language)
                .then(found => {
                    if (!cancelled) setWorld({ term, places: found.filter(({ countryName }) => countryName !== null), state: 'ready' });
                })
                .catch(() => { if (!cancelled) setWorld({ term, places: [], state: 'failed' }); })
                .finally(() => clearTimeout(slow));
        }, TYPING_PAUSE_MS);
        return () => {
            cancelled = true;
            clearTimeout(search);
            clearTimeout(slow);
        };
    }, [term, language, attempt]);
    return { world, retry: () => setAttempt(count => count + 1) };
};

/** The place the prayer times are for: the districts of Türkiye at once, under them the world's cities */
export const PrayerLocationPicker: React.FC<PrayerLocationPickerProps> = ({ currentId, onSelect, onClose }) => {
    const { t, i18n } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const [query, setQuery] = useState('');

    const term = query.trim();
    const own = useMemo(() => searchTurkishPlaces(term), [term]);
    const { world, retry } = useWorldPlaces(term, i18n.language);
    const nothingFound = own.length === 0 && world.places.length === 0 && world.state === 'ready' && world.term === term;

    const nameOf = ({ location, countryName, district }: PlaceMatch) => {
        if (countryName !== null) return formatLocationName(location);
        const names = placeNames(location);
        if (district) return `${district}, ${names.province}`;
        return names.district ? `${names.province} - ${names.district}` : names.province;
    };

    const row = (match: PlaceMatch) => {
        const { location, countryName, district } = match;
        const isCurrent = location.id === currentId && !district;
        const names = placeNames(location);
        const under = district ? t('prayerTimesScreen.timesOf', { place: names.district ?? names.province }) : countryName;
        return (
            <TouchableOpacity
                key={`${location.id} ${district ?? ''}`}
                style={styles.item}
                onPress={() => onSelect(location)}
                accessibilityRole="button"
                accessibilityState={{ selected: isCurrent }}
            >
                <Text style={[common.text, isCurrent && styles.current]}>
                    {nameOf(match)}
                </Text>
                {under !== null && <Text style={common.smallText}>{under}</Text>}
            </TouchableOpacity>
        );
    };

    // A Modal, not an inline overlay: common.modalOverlay only covers the screen on the web
    return (
        <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
        <View style={common.modalOverlay}>
            <View style={[common.modalContent, styles.content]}>
                <View style={[common.rowBetween, common.mbMd]}>
                    <Text style={[common.modalTitle, common.mb0]}>{t('prayerTimesScreen.selectLocation')}</Text>
                    <TouchableOpacity onPress={onClose} hitSlop={SPACING.sm} accessibilityRole="button" accessibilityLabel={t('common.close')}>
                        <Ionicons name="close" size={24} color={theme.text} />
                    </TouchableOpacity>
                </View>
                <SearchInput
                    style={[styles.search, { backgroundColor: theme.background }]}
                    icon
                    value={query}
                    onChangeText={setQuery}
                    onClear={() => setQuery('')}
                    autoCorrect={false}
                    placeholder={t('prayerTimesScreen.searchPlaceholder')}
                />
                <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
                    {own.map(row)}
                    {world.places.map(row)}
                    {world.state === 'loading' && (
                        <View style={styles.state} accessibilityLiveRegion="polite">
                            <ActivityIndicator size="small" color={theme.primary} />
                            <Text style={common.smallText}>{t('prayerTimesScreen.worldLoading')}</Text>
                        </View>
                    )}
                    {world.state === 'failed' && (
                        <View style={styles.state} accessibilityLiveRegion="polite">
                            <Text style={[common.smallText, common.flex1]}>{t('prayerTimesScreen.worldFailed')}</Text>
                            <TouchableOpacity onPress={retry} hitSlop={SPACING.sm} accessibilityRole="button">
                                <Text style={styles.retry}>{t('prayerTimesScreen.retry')}</Text>
                            </TouchableOpacity>
                        </View>
                    )}
                    {nothingFound && <Text style={common.note}>{t('prayerTimesScreen.noPlaces')}</Text>}
                    {world.places.length > 0 && (
                        <TouchableOpacity
                            style={styles.source}
                            onPress={() => { Linking.openURL(CITY_SOURCE.url).catch(() => { }); }}
                            accessibilityRole="link"
                            {...externalLinkProps(CITY_SOURCE.url)}
                        >
                            <Text style={common.footerText}>{t('prayerTimesScreen.citySource', { name: CITY_SOURCE.name })}</Text>
                        </TouchableOpacity>
                    )}
                </ScrollView>
            </View>
        </View>
        </Modal>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    content: {
        backgroundColor: theme.cardBackground,
        width: '90%',
        maxHeight: '80%',
        padding: 20,
    },
    // Not flex: 1 — inside a box sized only by maxHeight the list would collapse to nothing
    list: {
        flexGrow: 0,
        flexShrink: 1,
    },
    search: {
        borderRadius: RADIUS.sm,
        paddingHorizontal: 12,
        marginBottom: 16,
        borderColor: theme.border,
        width: '100%',
    },
    item: {
        paddingVertical: 12,
        borderBottomWidth: 1,
        borderBottomColor: theme.border,
    },
    current: {
        fontWeight: '700',
        color: theme.primary,
    },
    state: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        paddingVertical: SPACING.md,
    },
    retry: {
        fontSize: 14,
        fontWeight: '600',
        color: theme.iconPrimary,
    },
    source: {
        paddingVertical: SPACING.md,
    },
});
