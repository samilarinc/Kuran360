import AsyncStorage from '@react-native-async-storage/async-storage';

export interface FinishedUmrah {
    /** Missing when ihram was switched on in a version that did not store the time. */
    startedAt?: number;
    finishedAt: number;
}

export interface UmrahProgress {
    tawafCount: number;
    sayCount: number;
    isIhram: boolean;
    /** When tawafCount last changed (epoch ms); missing in data stored by older versions. */
    tawafChangedAt?: number;
    /** A lap of this tawaf was counted, or may have been missed, on a poor signal. */
    tawafUncertain?: boolean;
    /** The automatic counter is on; still set at launch if the app was closed under it. */
    tawafTracking?: boolean;
    /** The same three for the sa'y. */
    sayChangedAt?: number;
    sayUncertain?: boolean;
    sayTracking?: boolean;
    ihramStartedAt?: number;
    talbiyahDone?: boolean;
    /** The tawaf prayer and zamzam; ticked by hand. */
    prayerDone?: boolean;
    /** Newest first. */
    history?: FinishedUmrah[];
}

const STORAGE_KEY = '@umrah_progress';
export const EMPTY_PROGRESS: UmrahProgress = { tawafCount: 0, sayCount: 0, isIhram: false };

const listeners = new Set<(progress: UmrahProgress) => void>();
// One change at a time: the tawaf counter and the buttons may both add a lap
let queue: Promise<unknown> = Promise.resolve();

export const loadUmrahProgress = async (): Promise<UmrahProgress> => {
    try {
        const stored = await AsyncStorage.getItem(STORAGE_KEY);
        return stored ? { ...EMPTY_PROGRESS, ...JSON.parse(stored) } : EMPTY_PROGRESS;
    } catch (error) {
        console.error('Error loading umrah progress:', error);
        return EMPTY_PROGRESS;
    }
};

export const updateUmrahProgress = (change: (progress: UmrahProgress) => UmrahProgress): Promise<UmrahProgress> => {
    const result = queue.then(async () => {
        const current = await loadUmrahProgress();
        const next = change(current);
        if (next.tawafCount !== current.tawafCount) {
            next.tawafChangedAt = Date.now();
            // The tawaf prayer belongs to the tawaf that is starting over
            if (next.tawafCount === 0) next.prayerDone = false;
            // Taken back to nothing by hand: whatever comes next is a new tawaf
            if (next.tawafCount === 0 && !next.tawafTracking) next.tawafUncertain = false;
        }
        if (next.sayCount !== current.sayCount) {
            next.sayChangedAt = Date.now();
            if (next.sayCount === 0 && !next.sayTracking) next.sayUncertain = false;
        }
        try {
            await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch (error) {
            console.error('Error saving umrah progress:', error);
        }
        listeners.forEach(listener => listener(next));
        return next;
    });
    queue = result;
    return result;
};

export const onUmrahProgressChanged = (listener: (progress: UmrahProgress) => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};
