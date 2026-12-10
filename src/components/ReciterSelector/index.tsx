import React from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Play } from 'lucide-react-native';
import { useSettings } from '@/contexts/SettingsContext';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { RadioListRow, RadioListLabel } from '@/components/RadioListRow';
import { RowIconButton } from '@/components/RowIconButton';
import { RECITER_PREVIEW_VERSE } from '@/constants/reciterPreview';
import { RECITER_SOURCES } from '@/constants/reciters';

/** Reciter list in the audio settings, grouped by source: a radio row per reciter with a play button to hear a sample. */
export const ReciterSelector: React.FC = () => {
    const { settings, updateSettings, availableReciters } = useSettings();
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
            {RECITER_SOURCES.map(source => (
                <React.Fragment key={source}>
                    <RadioListLabel>{t(`reciterSelector.sources.${source}`)}</RadioListLabel>
                    {availableReciters.filter(reciter => reciter.source === source).map(reciter => (
                        <RadioListRow
                            key={reciter.id}
                            title={reciter.name}
                            selected={settings.selectedReciter === reciter.id}
                            onPress={() => updateSettings({ selectedReciter: reciter.id })}
                            action={
                                <RowIconButton
                                    icon={Play}
                                    filled
                                    onPress={() => playPreview(reciter.id)}
                                    accessibilityLabel={t('reciterSelector.preview')}
                                />
                            }
                        />
                    ))}
                </React.Fragment>
            ))}
        </View>
    );
};
