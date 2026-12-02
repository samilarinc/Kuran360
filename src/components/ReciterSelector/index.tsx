import React from 'react';
import { useTranslation } from 'react-i18next';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Play } from 'lucide-react-native';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { SPACING, Theme } from '@/theme';
import { RECITER_PREVIEW_VERSE } from '@/constants/reciterPreview';

/**
 * Reciter list in the audio settings: rows lined up with the switch rows above them (same padding, hairline
 * separators and icon box), a radio on the left to choose and a play button on the right to hear a sample.
 */
export const ReciterSelector: React.FC = () => {
    const { settings, updateSettings, availableReciters } = useSettings();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { playPreviewWithReciter } = useGlobalAudio();
    const { t } = useTranslation();

    const playPreview = async (reciterId: string) => {
        try {
            // Plays a sample without changing the chosen reciter
            await playPreviewWithReciter(RECITER_PREVIEW_VERSE, reciterId);
        } catch (error) {
            console.log('Preview playback failed:', error);
        }
    };

    return (
        <View>
            <Text style={styles.label}>{t('reciterSelector.title')}</Text>
            {availableReciters.map((reciter) => {
                const selected = settings.selectedReciter === reciter.id;
                return (
                    <View key={reciter.id} style={[styles.row, selected && styles.rowSelected]}>
                        <TouchableOpacity
                            style={styles.choose}
                            onPress={() => updateSettings({ selectedReciter: reciter.id })}
                            activeOpacity={0.7}
                            accessibilityRole="radio"
                            accessibilityState={{ selected }}
                        >
                            <View style={[common.pickerRadio, selected && common.pickerRadioSelected]}>
                                {selected && <View style={common.pickerRadioDot} />}
                            </View>
                            <Text style={[styles.name, selected && styles.nameSelected]} numberOfLines={1}>
                                {reciter.name}
                            </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={styles.play}
                            onPress={() => playPreview(reciter.id)}
                            activeOpacity={0.6}
                            accessibilityLabel={t('reciterSelector.preview')}
                            hitSlop={8}
                        >
                            <Play size={14} color={theme.iconPrimary} fill={theme.iconPrimary} />
                        </TouchableOpacity>
                    </View>
                );
            })}
        </View>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => {
    return StyleSheet.create({
        label: {
            ...common.sectionLabel,
            paddingHorizontal: SPACING.md,
            paddingTop: SPACING.sm + SPACING.xs,
            paddingBottom: SPACING.xs,
        },
        row: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: SPACING.md,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: theme.border + '30',
        },
        rowSelected: {
            backgroundColor: theme.primary + '10',
        },
        choose: {
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.sm + SPACING.xs,
            paddingVertical: SPACING.sm + SPACING.xs,
        },
        name: {
            ...common.text,
            flex: 1,
        },
        nameSelected: {
            fontWeight: '600',
            color: theme.primary,
        },
        // Same size and tint as the switch rows' icon box
        play: {
            width: 30,
            height: 30,
            borderRadius: 8,
            backgroundColor: theme.iconPrimary + '1A',
            alignItems: 'center',
            justifyContent: 'center',
            marginLeft: SPACING.sm,
        },
    });
};
