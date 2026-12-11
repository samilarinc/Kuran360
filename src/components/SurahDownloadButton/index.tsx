import React from 'react';
import { Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ArrowDownToLine, CircleCheck } from 'lucide-react-native';
import { HeaderIconButton } from '@/components/HeaderIconButton';
import { useSettings } from '@/contexts/SettingsContext';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { getReciter } from '@/constants/reciters';
import { downloadAudioUnit, useAudioQueue, useOfflineFiles } from '@/services/offlineAudio';
import { AudioUnit, isDownloadableReciter, unitFraction, unitKey } from '@/utils/offlineAudioUnits';

/**
 * Header button of the surah screen: downloads the surah's recitation by the selected reciter for offline
 * listening. While it downloads, and once it is on the device, it opens the reciter's offline page instead.
 * Nothing for reciters that can't be downloaded.
 */
export const SurahDownloadButton: React.FC<{ surahNumber: number }> = ({ surahNumber }) => {
    const { t } = useTranslation();
    const { settings, availableReciters } = useSettings();
    const { goToOfflineAudio } = useNavigationHelpers();
    const reciter = availableReciters.find(r => r.id === settings.selectedReciter);
    const downloadable = isDownloadableReciter(reciter);
    const files = useOfflineFiles(downloadable ? reciter!.id : null);
    const queue = useAudioQueue();
    if (!downloadable || !reciter) return null;

    const unit: AudioUnit = { kind: 'surah', number: surahNumber };
    const done = unitFraction(unit, files) === 1;
    const mine = queue.reciterId === reciter.id;
    const busy = mine && [queue.current, ...queue.pending].some(u => u && (unitKey(u) === unitKey(unit) || u.kind === 'all'));

    const onPress = () => {
        if (done || busy) {
            goToOfflineAudio(reciter.id);
            return;
        }
        if (downloadAudioUnit(reciter.id, unit) === 'busy') {
            Alert.alert(t('offlineAudio.busyTitle'), t('offlineAudio.busyMessage', { name: getReciter(queue.reciterId ?? reciter.id).name }));
        }
    };

    return (
        <HeaderIconButton
            icon={done ? CircleCheck : ArrowDownToLine}
            accessibilityLabel={done ? t('offlineAudio.openOffline', { name: reciter.name }) : t('offlineAudio.downloadSurah')}
            onPress={onPress}
            active={busy}
        />
    );
};
