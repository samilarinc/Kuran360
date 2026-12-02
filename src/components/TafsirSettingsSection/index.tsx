import React from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSettings } from '@/contexts/SettingsContext';
import { RadioListRow } from '@/components/RadioListRow';
import { TAFSIR_SOURCES } from '@/services/tafsir';

/**
 * Settings: which tafsir the tafsir page opens with. Downloading tafsirs for offline use is on the data management
 * screen.
 */
export const TafsirSettingsSection: React.FC = () => {
    const { t } = useTranslation();
    const { settings, updateSettings } = useSettings();

    return (
        <View>
            {TAFSIR_SOURCES.map(source => (
                <RadioListRow
                    key={source.id}
                    title={t(`tafsir.sources.${source.id}.name`)}
                    note={source.incomplete ? t('tafsir.incompleteNote') : undefined}
                    selected={settings.tafsirSource === source.id}
                    onPress={() => updateSettings({ tafsirSource: source.id })}
                />
            ))}
        </View>
    );
};
