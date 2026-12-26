import { useEffect } from 'react';
import { useSettings } from '@/contexts/SettingsContext';
import { loadOfflineAudio, setAudioWifiOnly } from '@/services/offlineAudio';

/** Hands the "only on Wi-Fi" setting to the offline reciter downloads (services/offlineAudio.ts) */
export const OfflineAudioSync: React.FC = () => {
    const { settings } = useSettings();
    const wifiOnly = !!settings.audioDownloadsWifiOnly;

    // Read what is downloaded at startup, for the download buttons and offline playback
    useEffect(() => {
        void loadOfflineAudio();
    }, []);

    useEffect(() => {
        setAudioWifiOnly(wifiOnly);
    }, [wifiOnly]);

    return null;
};
