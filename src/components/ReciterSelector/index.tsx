import React from 'react';
import { useTranslation } from 'react-i18next';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { Play } from 'lucide-react-native';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { RadioListRow, RadioListLabel } from '@/components/RadioListRow';
import { SPACING, Theme } from '@/theme';
import { RECITER_PREVIEW_VERSE } from '@/constants/reciterPreview';

/** Reciter list in the audio settings: a radio row per reciter with a play button to hear a sample. */
export const ReciterSelector: React.FC = () => {
    const { settings, updateSettings, availableReciters } = useSettings();
    const { theme } = useTheme();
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
            <RadioListLabel>{t('reciterSelector.title')}</RadioListLabel>
            {availableReciters.map(reciter => (
                <RadioListRow
                    key={reciter.id}
                    title={reciter.name}
                    selected={settings.selectedReciter === reciter.id}
                    onPress={() => updateSettings({ selectedReciter: reciter.id })}
                    action={
                        <TouchableOpacity
                            style={styles.play}
                            onPress={() => playPreview(reciter.id)}
                            activeOpacity={0.6}
                            accessibilityLabel={t('reciterSelector.preview')}
                            hitSlop={8}
                        >
                            <Play size={14} color={theme.iconPrimary} fill={theme.iconPrimary} />
                        </TouchableOpacity>
                    }
                />
            ))}
        </View>
    );
};

const createStyles = (theme: Theme) =>
    StyleSheet.create({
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
