import { useEffect, useState } from 'react';
import type { PrayerMethodId } from '@/data/prayerMethods';
import { PrayerLocation, fetchUsedMethod } from '@/services/prayerTimes';

/** The method the place's times are by: the chosen one, or the one that stands in for it there; null until it is known */
export const useUsedMethod = (location: PrayerLocation): PrayerMethodId | null => {
    const [known, setKnown] = useState<{ location: PrayerLocation; method: PrayerMethodId } | null>(null);
    useEffect(() => {
        let cancelled = false;
        void fetchUsedMethod(location).then(method => { if (!cancelled) setKnown({ location, method }); });
        return () => { cancelled = true; };
    }, [location]);
    return known?.location === location ? known.method : null;
};
