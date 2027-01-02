import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useSettings } from '@/contexts/SettingsContext';
import { usePrayerLocation } from '@/hooks/usePrayerLocation';
import { useToday } from '@/hooks/useToday';
import { fetchPrayerTimes, isPrayerAnswered } from '@/services/prayerTimes';
import { EndingPrayer, endingPrayer, loadPrayed, markPrayed } from '@/services/prayerReminder';
import { PrayerTime } from '@/types';

const TICK_MS = 15_000;

/** The prayer about to run out and not yet marked as prayed, kept up to date while the app is open */
export const useEndingPrayer = () => {
    const { settings } = useSettings();
    const enabled = !settings.hidePrayerReminder;
    const location = usePrayerLocation();
    const today = useToday(location.zone);
    const [times, setTimes] = useState<PrayerTime[] | null>(null);
    const [prayed, setPrayed] = useState<string[] | null>(null);
    const [ending, setEnding] = useState<EndingPrayer | null>(null);

    useEffect(() => { void loadPrayed().then(setPrayed); }, []);

    useEffect(() => {
        if (!enabled) return;
        let cancelled = false;
        setTimes(null);
        void fetchPrayerTimes(location).then(loaded => { if (!cancelled) setTimes(loaded); });
        return () => { cancelled = true; };
    }, [enabled, location, today]);

    useEffect(() => {
        if (!enabled || !times || !prayed) {
            setEnding(null);
            return;
        }
        const check = () => {
            const found = endingPrayer(times, new Date(), location.zone);
            const next = found && !prayed.includes(found.id) && !isPrayerAnswered(found.id) ? found : null;
            setEnding(current => (current?.id === next?.id && current?.minutes === next?.minutes ? current : next));
        };
        check();
        const timer = setInterval(check, TICK_MS);
        const appState = AppState.addEventListener('change', state => { if (state === 'active') check(); });
        return () => {
            clearInterval(timer);
            appState.remove();
        };
    }, [enabled, times, prayed, location.zone]);

    const prayedNow = useCallback((id: string) => {
        setPrayed(marks => [...(marks ?? []), id]);
        markPrayed(id).catch(error => console.warn('Marking the prayer failed:', error));
    }, []);

    return { ending, markPrayed: prayedNow };
};
