import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronRight, Info } from 'lucide-react-native';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { createStyles as createSettingItemStyles } from '@/components/SettingItem';
import { ArabicText } from '@/components/ArabicText';
import { FONT_SIZES, SPACING, Theme } from '@/theme';

const EXAMPLE_FONT_SIZE = FONT_SIZES.arabic + 2;
import { SHOWN_TAJWEED_GROUPS, TajweedGroup } from '@/utils/tajweed';
import { SlidingModal } from '@/components/SlidingModal';

// An example word per group in the app's spelling, split into [before, colored part, after]
const EXAMPLES: Record<TajweedGroup, [string, string, string]> = {
    gunne: ['اِ', 'نَّ', ''],
    ihfa: ['مِ', 'نْكُ', 'مْ'],
    iklab: ['مِ', 'نْ بَ', 'عْدِ'],
    idgam: ['مِ', 'نْ رَ', 'بِّهِمْ'],
    kalkale: ['اَحَ', 'دٌ', ''],
    med: ['قَ', 'ا', 'لَ'],
    uzunMed: ['جَٓ', 'ا', 'ءَ'],
    silent: ['وَ', 'ال', 'شَّمْسِ'],
};

/** Settings row that opens the color legend of colored tajweed in a bottom sheet. */
export const TajweedLegendRow: React.FC<{ iconColor: string }> = ({ iconColor }) => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    const rowStyles = useThemedStyles(createSettingItemStyles);
    const [open, setOpen] = useState(false);

    return (
        <>
            <TouchableOpacity style={rowStyles.settingItem} onPress={() => setOpen(true)} activeOpacity={0.6}>
                <View style={common.rowFill}>
                    <View style={[rowStyles.settingIconWrap, { backgroundColor: iconColor + '1A' }]}>
                        <Info size={16} color={iconColor} />
                    </View>
                    <View style={rowStyles.settingInfo}>
                        <Text style={rowStyles.settingLabel}>{t('tajweed.legendTitle')}</Text>
                    </View>
                </View>
                <ChevronRight size={18} color={theme.textSecondary} />
            </TouchableOpacity>
            <TajweedLegendSheet visible={open} onClose={() => setOpen(false)} />
        </>
    );
};

const TajweedLegendSheet: React.FC<{ visible: boolean; onClose: () => void }> = ({ visible, onClose }) => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const insets = useSafeAreaInsets();

    return (
        <SlidingModal visible={visible} onRequestClose={onClose}>
            <View style={common.sheetOverlay}>
                <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('tajweed.close')} />
                <View style={[common.sheetContainer, { paddingBottom: SPACING.lg + insets.bottom }]}>
                    <View style={common.sheetHandle} />
                    <View style={common.pickerHeader}>
                        <Text style={common.pickerHeaderTitle}>{t('tajweed.legendTitle')}</Text>
                        <TouchableOpacity onPress={onClose} style={common.pickerCloseButton} accessibilityLabel={t('tajweed.close')}>
                            <Text style={common.pickerCloseButtonText}>✕</Text>
                        </TouchableOpacity>
                    </View>
                    <ScrollView style={common.pickerList} showsVerticalScrollIndicator={false}>
                        {SHOWN_TAJWEED_GROUPS.map(group => {
                            const color = theme.tajweedColors[group];
                            const [before, colored, after] = EXAMPLES[group];
                            return (
                                <View key={group} style={styles.row}>
                                    <View style={[styles.swatch, { backgroundColor: color }]} />
                                    <View style={common.flex1}>
                                        <Text style={[styles.name, { color }]}>{t(`tajweed.groups.${group}.name`)}</Text>
                                        <Text style={styles.hint}>{t(`tajweed.groups.${group}.hint`)}</Text>
                                    </View>
                                    <ArabicText style={styles.example}>
                                        {before}
                                        <Text style={{ color }}>{colored}</Text>
                                        {after}
                                    </ArabicText>
                                </View>
                            );
                        })}
                    </ScrollView>
                </View>
            </View>
        </SlidingModal>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) =>
    StyleSheet.create({
        row: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.md,
            paddingVertical: SPACING.sm,
            paddingHorizontal: SPACING.sm,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: theme.border,
        },
        swatch: {
            width: 14,
            height: 14,
            borderRadius: 7,
        },
        name: {
            ...common.text,
            fontWeight: '600',
        },
        hint: {
            ...common.smallText,
            color: theme.textSecondary,
            marginTop: 2,
        },
        example: {
            ...common.arabicText,
            fontSize: EXAMPLE_FONT_SIZE,
            lineHeight: EXAMPLE_FONT_SIZE * 1.6,
            minWidth: 72,
        },
    });
