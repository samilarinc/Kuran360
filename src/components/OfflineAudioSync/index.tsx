import { useEffect } from 'react';
import { loadOfflineAudio } from '@/services/offlineAudio';

/** Reads what is downloaded at startup, for the download buttons and offline playback */
export const OfflineAudioSync: React.FC = () => {
    useEffect(() => {
        loadOfflineAudio();
    }, []);

    return null;
};
