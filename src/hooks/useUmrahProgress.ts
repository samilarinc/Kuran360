import { useEffect, useState } from 'react';
import { loadUmrahProgress, onUmrahProgressChanged, UmrahProgress } from '@/services/umrahProgress';

/** The stored umrah progress, following every change to it; null until it is read. */
export const useUmrahProgress = (): UmrahProgress | null => {
    const [progress, setProgress] = useState<UmrahProgress | null>(null);
    useEffect(() => {
        const unsubscribe = onUmrahProgressChanged(setProgress);
        // A change that came in while reading is newer than what was read
        void loadUmrahProgress().then(stored => setProgress(current => current ?? stored));
        return unsubscribe;
    }, []);
    return progress;
};
