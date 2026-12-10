import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

const startOfToday = () => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
};

/**
 * The current local day (midnight), kept fresh for screens left open: the value changes
 * at local midnight and when the app returns to the foreground, and is otherwise stable.
 */
export const useToday = (): Date => {
    const [today, setToday] = useState(startOfToday);

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const refresh = () => setToday(prev => {
            const next = startOfToday();
            return next.getTime() === prev.getTime() ? prev : next;
        });
        const schedule = () => {
            const now = new Date();
            const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
            // A little past midnight, so the timer never fires just before the day turns
            timer = setTimeout(() => { refresh(); schedule(); }, nextMidnight.getTime() - now.getTime() + 1000);
        };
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
    }, []);

    return today;
};
