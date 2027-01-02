import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { placeInstant, placeNow } from '@/utils/placeTime';

const RETRY_MS = 60_000;

const startOfToday = (zone: string | undefined) => {
    const now = zone ? placeNow(zone) : new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
};

/**
 * The current local day (midnight), kept fresh for screens left open: the value changes
 * at local midnight and when the app returns to the foreground, and is otherwise stable.
 * With a time zone it is the day there, as a local date.
 */
export const useToday = (zone?: string): Date => {
    const [today, setToday] = useState(() => startOfToday(zone));

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const refresh = () => setToday(prev => {
            const next = startOfToday(zone);
            return next.getTime() === prev.getTime() ? prev : next;
        });
        const schedule = () => {
            const day = startOfToday(zone);
            const tomorrow = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
            const nextMidnight = zone ? placeInstant(zone, tomorrow, '00:00') : tomorrow;
            const wait = nextMidnight.getTime() - Date.now();
            // A little past midnight, so the timer never fires just before the day turns. Where the clock skips midnight
            // (Santiago, in spring) the time found for it can pass an hour before the day turns
            timer = setTimeout(() => { refresh(); schedule(); }, wait > 0 ? wait + 1000 : RETRY_MS);
        };
        refresh();
        schedule();
        const subscription = AppState.addEventListener('change', state => {
            if (state !== 'active') return;
            refresh();
            if (timer) clearTimeout(timer);
            schedule();
        });
        return () => {
            if (timer) clearTimeout(timer);
            subscription.remove();
        };
    }, [zone]);

    return today;
};
