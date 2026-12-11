import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { BookOpen } from 'lucide-react-native';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { createStyles as createSettingItemStyles } from '@/components/SettingItem';
import { SPACING } from '@/theme';
import { AppSettings } from '@/types';
import { hasContinuousPageAudio } from '@/constants/reciters';

const MODES: AppSettings['pageAudioMode'][] = ['page', 'verse'];

/**
 * How the page view's play button reads a page: the reciter's continuous page recording, or verse by verse.
 * Only shown for reciters that have page recordings (or surah recordings with verse timings).
 */
export const PageAudioModeSetting: React.FC<{ iconColor: string }> = ({ iconColor }) => {
    const { settings, updateSettings, availableReciters } = useSettings();
    const { common } = useTheme();
    const rowStyles = useThemedStyles(createSettingItemStyles);
    const { t } = useTranslation();

    if (!hasContinuousPageAudio(availableReciters.find(r => r.id === settings.selectedReciter))) return null;

    return (
        <View style={[rowStyles.settingItem, styles.item]}>
            <View style={common.rowFill}>
                <View style={[rowStyles.settingIconWrap, { backgroundColor: iconColor + '1A' }]}>
                    <BookOpen size={17} color={iconColor} />
                </View>
                <Text style={rowStyles.settingLabel}>{t('settingsScreen.items.pageAudioTitle')}</Text>
            </View>
            <View style={common.segmented} accessibilityRole="radiogroup" accessibilityLabel={t('settingsScreen.items.pageAudioTitle')}>
                {MODES.map(mode => {
                    const active = settings.pageAudioMode === mode;
                    return (
                        <TouchableOpacity
                            key={mode}
                            style={[common.segment, active && common.segmentActive]}
                            onPress={() => updateSettings({ pageAudioMode: mode })}
                            activeOpacity={0.8}
                            accessibilityRole="radio"
                            accessibilityState={{ selected: active }}
                        >
                            <Text style={[common.segmentText, active && common.segmentTextActive]} numberOfLines={1}>
                                {t(`settingsScreen.items.pageAudioModes.${mode}`)}
                            </Text>
                            {active && <View style={common.segmentGilding} />}
                        </TouchableOpacity>
                    );
                })}
            </View>
        </View>
    );
};

const styles = StyleSheet.create({
    // The segmented control goes under the label, full width
    item: {
        flexDirection: 'column',
        alignItems: 'stretch',
        gap: SPACING.sm,
    },
});
