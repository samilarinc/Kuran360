import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as Location from 'expo-location';
import { createPositionWatch, PositionSource, PositionState } from '@/services/positionWatch';
import type { Fix } from '@/utils/routeFollowing';

const fixOf = ({ coords, timestamp }: Location.LocationObject): Fix =>
    ({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy ?? 50, time: timestamp });

const SOURCE: PositionSource = {
    watch: (onFix, ask) => Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, distanceInterval: 3, timeInterval: 2000, mayShowUserSettingsDialog: ask },
        position => onFix(fixOf(position)),
    ),
    once: async () => {
        // Browsers hand out an old position unless told its age
        const options = { accuracy: Location.Accuracy.High, mayShowUserSettingsDialog: false, maximumAge: 0 };
        return fixOf(await Location.getCurrentPositionAsync(options));
    },
};

/** The user's position for as long as the screen is open. Asks for permission only through start() and precise(). */
export const usePosition = () => {
    const [{ fix, state }, setPosition] = useState<{ fix: Fix | null; state: PositionState }>({ fix: null, state: 'off' });
    const watch = useRef<ReturnType<typeof createPositionWatch> | null>(null);

    useEffect(() => {
        const mine = createPositionWatch(SOURCE, (next, how) => setPosition({ fix: next, state: how }));
        watch.current = mine;
        Location.getForegroundPermissionsAsync().then(({ status }) => { if (status === 'granted') mine.listen(); }).catch(() => { });
        return () => mine.stop();
    }, []);

    const allowed = useCallback(async () => {
        const mine = watch.current;
        const permission = await Location.requestForegroundPermissionsAsync().catch(() => null);
        if (permission?.status === 'granted') return mine;
        mine?.deny(Platform.OS !== 'web' && permission?.canAskAgain === false ? 'blocked' : 'refused');
        return null;
    }, []);

    /** Resolves with the position, or null when none can be had */
    const start = useCallback(async () => (await allowed())?.current() ?? null, [allowed]);
    /** Resolves with a fresh position good to this many metres, or null */
    const precise = useCallback(async (metres: number) => (await allowed())?.precise(metres) ?? null, [allowed]);

    return { fix, state, start, precise };
};
