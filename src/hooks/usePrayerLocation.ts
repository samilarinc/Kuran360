import { useMemo } from 'react';
import { useSettings } from '@/contexts/SettingsContext';
import { chosenPrayerLocation } from '@/services/prayerPlace';
import type { PrayerLocation } from '@/services/prayerTimes';

/** The place and method chosen for the prayer times; the same object until one of them changes, also when the account sends the same settings again */
export const usePrayerLocation = (): PrayerLocation => {
    const content = JSON.stringify(chosenPrayerLocation(useSettings().settings));
    return useMemo(() => JSON.parse(content), [content]);
};
