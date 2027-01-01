import React, { useMemo, useState } from 'react';
import { View, Text, Modal, TouchableOpacity, StyleSheet } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { SearchInput } from '@/components/SearchInput';
import { PRAYER_LOCATIONS, PrayerLocation } from '@/services/prayerTimes';
import { RADIUS, Theme } from '@/theme';

interface PrayerLocationPickerProps {
    currentId: string;
    onSelect: (location: PrayerLocation) => void;
    onClose: () => void;
}

/** The searchable city/district list the prayer times come from */
export const PrayerLocationPicker: React.FC<PrayerLocationPickerProps> = ({ currentId, onSelect, onClose }) => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const [query, setQuery] = useState('');

    const locations = useMemo(() => {
        if (!query) return PRAYER_LOCATIONS.slice(0, 50);
        const q = query.toLocaleLowerCase('tr');
        return PRAYER_LOCATIONS.filter(l =>
            l.cityName.toLocaleLowerCase('tr').includes(q) ||
            (l.districtName && l.districtName.toLocaleLowerCase('tr').includes(q))
        ).slice(0, 50);
    }, [query]);

    // A Modal, not an inline overlay: common.modalOverlay only covers the screen on the web
    return (
        <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
        <View style={common.modalOverlay}>
            <View style={[common.modalContent, styles.content]}>
                <View style={[common.rowBetween, common.mbMd]}>
                    <Text style={[common.modalTitle, common.mb0]}>{t('prayerTimesScreen.selectLocation')}</Text>
                    <TouchableOpacity onPress={onClose}>
                        <Ionicons name="close" size={24} color={theme.text} />
                    </TouchableOpacity>
                </View>
                <SearchInput
                    style={[styles.search, { backgroundColor: theme.background }]}
                    icon
                    value={query}
                    onChangeText={setQuery}
                    placeholder={t('prayerTimesScreen.searchPlaceholder')}
                />
                <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
                    {locations.map((loc) => (
                        <TouchableOpacity key={loc.id} style={styles.item} onPress={() => onSelect(loc)}>
                            <Text style={[common.text, loc.id === currentId && styles.current]}>
                                {loc.cityName}{loc.districtName ? ` - ${loc.districtName}` : ''}
                            </Text>
                        </TouchableOpacity>
                    ))}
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
});
