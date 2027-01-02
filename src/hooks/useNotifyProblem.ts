import { useEffect, useState } from 'react';
import { useToday } from '@/hooks/useToday';
import { NotifyProblem, PrayerLocation, isPrayerNotificationSupported, notifyProblem } from '@/services/prayerTimes';

/** What this app version can't do for the place (see notifyProblem); null until it is known, and where nothing rings anyway */
export const useNotifyProblem = (location: PrayerLocation): NotifyProblem | null => {
    const [found, setFound] = useState<{ location: PrayerLocation; problem: NotifyProblem | null } | null>(null);
    // Summer time begins and ends, here or there
    const day = useToday();
    useEffect(() => {
        if (!isPrayerNotificationSupported()) return;
        let cancelled = false;
        void notifyProblem(location).then(problem => { if (!cancelled) setFound({ location, problem }); });
        return () => { cancelled = true; };
    }, [location, day]);
    return found?.location === location ? found.problem : null;
};
