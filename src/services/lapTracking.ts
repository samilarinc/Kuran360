import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Location from 'expo-location';
import i18n from '@/i18n';
import { requestNotificationPermission } from '@/services/prayerTimes';
import { loadUmrahProgress, updateUmrahProgress } from '@/services/umrahProgress';
import { SayStatus, SayTracker } from '@/utils/sayTracker';
import { LAPS, LatLon, TawafLap, TawafStatus, TawafTracker } from '@/utils/tawafTracker';
import { LAP_KEYS, LapCounter } from '@/utils/umrahSteps';
import { TawafAlert, TawafNative } from '../../modules/tawaf-tracker';

/**
 * Counts the laps of a tawaf or a sa'y while the user walks, also with the screen off: modules/tawaf-tracker keeps the
 * app running and sends locations and motion, a tracker turns them into laps, and each one is stored and announced.
 * One of the two is counted at a time.
 */

export const isLapTrackingSupported = !!TawafNative && !Platform.isTV;
/** The dev app can count laps around any spot, to try it out away from Mecca. */
export const canTestLapTracking = isLapTrackingSupported && Constants.expoConfig?.name === 'Kuran360 Dev';

/** Someone away from the mosque for this long is done or has gone elsewhere. */
const STOP_WHEN_FAR_MS = 5 * 60_000;

/** Phones without a gyroscope send no motion, and a sa'y is counted by nothing else. */
const NO_MOTION_MS = 15_000;

const FLAGS = {
    tawaf: { tracking: 'tawafTracking', uncertain: 'tawafUncertain' },
    say: { tracking: 'sayTracking', uncertain: 'sayUncertain' },
} as const;

export type LapStatus = TawafStatus | SayStatus;

/** What the two trackers have in common. */
interface LapTracker {
    readonly status: LapStatus;
    readonly position: number | null;
    readonly doubtful: boolean;
    readonly farSince: number | null;
    /** No lap counted yet, so `beginAtStart` still means something. */
    readonly canBegin: boolean;
    addLocation(time: number, point: LatLon, accuracy: number): TawafLap | null | undefined;
    addMotion(time: number, turn: number, steps: number, seconds: number): TawafLap | null;
    addedByHand(): void;
    removedByHand(): void;
    /** The user is where the first lap begins, and begins now. */
    beginAtStart(): void;
}

export type LapTrackingError = 'denied' | 'imprecise' | 'noMotion' | 'failed' | 'far' | 'interrupted';

export interface LapTracking {
    /** The one being counted, or that `error` is about. */
    counter: LapCounter | null;
    active: boolean;
    status: LapStatus;
    /** Tawaf: degrees counterclockwise from the Black Stone line. Sa'y: 0 at Safa to 1 at Marwa. null while unknown. */
    position: number | null;
    error: LapTrackingError | null;
    /** The user can still say that they are at the start and their first lap begins now. */
    canBegin: boolean;
}

const IDLE: LapTracking = { counter: null, active: false, status: 'locating', position: null, error: null, canBegin: false };

let state = IDLE;
let tracker: LapTracker | null = null;
let subscriptions: { remove: () => void }[] = [];
let motionCheck: ReturnType<typeof setTimeout> | undefined;
let hasMotion = false;
let starting: LapCounter | null = null;
/** The user has said that they are at the start. */
let begunAtStart = false;
/** What was stored as uncertain before this count went on. */
let uncertainBefore = false;
/** The tracker's doubt is already stored with the count. */
let doubtStored = false;
/** Goes up with every stop, so that a start still waiting for something notices it was called off. */
let stops = 0;
const listeners = new Set<() => void>();

const setState = (change: Partial<LapTracking>) => {
    state = { ...state, ...change };
    listeners.forEach(listener => listener());
};

export const getLapTracking = () => state;
export const subscribeLapTracking = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};

const release = () => {
    clearTimeout(motionCheck);
    subscriptions.forEach(subscription => subscription.remove());
    subscriptions = [];
    tracker = null;
};

const stop = async (counter: LapCounter | null, error: LapTrackingError | null) => {
    if (!TawafNative) return;
    stops++;
    release();
    setState({ ...IDLE, counter: error && counter, error });
    const uncertain = counter && FLAGS[counter].uncertain;
    await Promise.all([
        // The count is settled either way
        TawafNative.stop().catch(reason => console.error('Error stopping the lap service:', reason)),
        updateUmrahProgress(progress => ({
            ...progress,
            tawafTracking: false,
            sayTracking: false,
            ...(uncertain && { [uncertain]: progress[uncertain] || error === 'interrupted' }),
        })),
    ]);
};

/** With `only`, a counter that is on, or starting, for the other one goes on. */
export const stopLapTracking = async (only?: LapCounter) => {
    const current = starting ?? (state.active ? state.counter : null);
    if (only && current && current !== only) return;
    await stop(state.counter, null);
};

/** The app was closed while laps were being counted: says so instead of showing the old count as if nothing happened. */
export const checkInterruptedTracking = async () => {
    if (!TawafNative || state.active || starting) return;
    const { tawafTracking, sayTracking } = await loadUmrahProgress();
    if ((tawafTracking || sayTracking) && !state.active && !starting) await stop(tawafTracking ? 'tawaf' : 'say', 'interrupted');
};

/** A failed announcement must not keep the count from going on or ending. */
const announce = (title: string, text: string, alert: TawafAlert) => {
    try {
        TawafNative?.announce(title, text, alert);
    } catch (error) {
        console.error('Error announcing a lap:', error);
    }
};

const handleLap = async (counter: LapCounter, { uncertain }: TawafLap) => {
    const key = LAP_KEYS[counter];
    const flag = FLAGS[counter].uncertain;
    const progress = await updateUmrahProgress(current => ({
        ...current,
        [key]: Math.min(LAPS, current[key] + 1),
        [flag]: current[flag] || uncertain,
    }));
    // Stopped by hand in the meantime
    if (!tracker || state.counter !== counter) return;
    const count = progress[key];
    const doubt = progress[flag];
    if (count >= LAPS) {
        if (doubt) {
            announce(i18n.t('lapTracking.lapDone', { lap: count }), i18n.t('lapTracking.checkCount'), 'uncertain');
        } else {
            announce(i18n.t(`lapTracking.${counter}.finished`), i18n.t('lapTracking.finishedText'), 'finished');
        }
        await stop(counter, null);
        return;
    }
    announce(
        i18n.t('lapTracking.lapDone', { lap: count }),
        i18n.t(doubt ? 'lapTracking.checkCount' : 'lapTracking.count', { count }),
        doubt ? 'uncertain' : 'lap',
    );
};

const update = (counter: LapCounter, time: number, lap: TawafLap | null) => {
    if (!tracker) return;
    const { status, position, doubtful, farSince } = tracker;
    setState({ status, position, canBegin: !begunAtStart && tracker.canBegin });
    if (doubtful && !doubtStored) {
        doubtStored = true;
        void updateUmrahProgress(progress => ({ ...progress, [FLAGS[counter].uncertain]: true }));
    }
    if (lap) void handleLap(counter, lap);
    if (farSince !== null && time - farSince > STOP_WHEN_FAR_MS) void stop(counter, 'far');
};

const stopWithoutMotion = () => {
    announce(i18n.t('lapTracking.say.counting'), i18n.t('lapTracking.errors.noMotion'), 'uncertain');
    void stop('say', 'noMotion');
};

const createTracker = async (counter: LapCounter, from: number, aroundHere: boolean): Promise<LapTracker> => {
    if (counter === 'say') return new SayTracker({ continuing: from, anywhere: aroundHere });
    if (!aroundHere) return new TawafTracker({ continuing: from > 0 });
    const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.BestForNavigation });
    return new TawafTracker({ continuing: from > 0, center: coords, lineBearing: null });
};

/** `from`: the laps already done, 0 to begin anew. `aroundHere` counts around the current spot, to try it out. */
export const startLapTracking = async (counter: LapCounter, from: number, aroundHere = false) => {
    if (!TawafNative || starting) return;
    if (state.active && state.counter === counter) return;
    starting = counter;
    if (state.active) await stop(state.counter, null);
    const stopsBefore = stops;
    const calledOff = () => stops !== stopsBefore;
    const { tracking, uncertain } = FLAGS[counter];
    const key = LAP_KEYS[counter];
    try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!permission.granted) {
            setState({ ...IDLE, counter, error: 'denied' });
            return;
        }
        if (calledOff()) return;
        // A sa'y only takes hints from the location
        if (counter === 'tawaf' && ((permission.android && permission.android.accuracy !== 'fine') || !TawafNative.isPrecise())) {
            setState({ ...IDLE, counter, error: 'imprecise' });
            return;
        }
        // Without it the laps are still counted, just not shown outside the app
        await requestNotificationPermission().catch(() => false);
        if (calledOff()) return;

        const next = await createTracker(counter, from, aroundHere);
        if (calledOff()) return;
        const stored = await updateUmrahProgress(progress => ({
            ...progress,
            [key]: from === 0 ? 0 : progress[key],
            [uncertain]: from > 0 && progress[uncertain],
            [tracking]: true,
        }));
        if (calledOff()) {
            await updateUmrahProgress(progress => ({ ...progress, [tracking]: false }));
            return;
        }
        doubtStored = begunAtStart = hasMotion = false;
        uncertainBefore = !!stored[uncertain];
        release();
        tracker = next;
        let firstLocation: number | null = null;
        subscriptions = [
            TawafNative.addListener('onLocation', ({ time, latitude, longitude, accuracy }) => {
                firstLocation ??= time;
                // The timer below stands still while the app isn't open
                if (counter === 'say' && !hasMotion && time - firstLocation > NO_MOTION_MS) {
                    stopWithoutMotion();
                    return;
                }
                update(counter, time, tracker?.addLocation(time, { latitude, longitude }, accuracy) ?? null);
            }),
            TawafNative.addListener('onMotion', ({ time, turn, steps, seconds }) => {
                hasMotion = true;
                clearTimeout(motionCheck);
                update(counter, time, tracker?.addMotion(time, turn, steps, seconds) ?? null);
            }),
            TawafNative.addListener('onStopped', () => { void stop(counter, 'interrupted'); }),
        ];
        await TawafNative.start(i18n.t(`lapTracking.${counter}.counting`), i18n.t('lapTracking.count', { count: from }));
        if (calledOff()) {
            await TawafNative.stop();
            return;
        }
        if (counter === 'say' && !hasMotion) motionCheck = setTimeout(stopWithoutMotion, NO_MOTION_MS);
        setState({ ...IDLE, counter, active: true, status: next.status, canBegin: next.canBegin });
    } catch (error) {
        console.error('Error starting lap tracking:', error);
        await stop(counter, 'failed');
    } finally {
        starting = null;
    }
};

/** The user is at the start and begins now: settles what the location alone can't. */
export const beginLapsAtStart = async () => {
    const { counter } = state;
    if (!tracker || !counter || !state.canBegin || tracker.status === 'far') return;
    tracker.beginAtStart();
    doubtStored = false;
    begunAtStart = true;
    setState({ canBegin: false, status: tracker.status, position: tracker.position });
    await updateUmrahProgress(progress => ({ ...progress, [FLAGS[counter].uncertain]: progress[LAP_KEYS[counter]] > 0 && uncertainBefore }));
};

/** Changes the count with the buttons; returns the new one. */
export const changeLapsByHand = async (counter: LapCounter, by: 1 | -1): Promise<number> => {
    const key = LAP_KEYS[counter];
    const flag = FLAGS[counter].uncertain;
    const counting = tracker && state.counter === counter ? tracker : null;
    if (counting) {
        if (by > 0) counting.addedByHand();
        else counting.removedByHand();
        setState({ canBegin: !begunAtStart && counting.canBegin });
    } else if (state.counter === counter && !starting) {
        setState({ counter: null, error: null });
    }
    // A correction settles the doubt, unless the tracker keeps to it
    const settled = !counting || (doubtStored && !counting.doubtful);
    if (counting && settled) doubtStored = false;
    const progress = await updateUmrahProgress(current => ({
        ...current,
        [key]: Math.max(0, Math.min(LAPS, current[key] + by)),
        [flag]: current[flag] && !settled,
    }));
    const count = progress[key];
    if (count >= LAPS) await stopLapTracking(counter);
    // Shows the new count in the ongoing notification; the updates go on as they are
    else if (counting && tracker === counting) {
        await TawafNative?.start(i18n.t(`lapTracking.${counter}.counting`), i18n.t('lapTracking.count', { count }))
            .catch(error => console.error('Error updating the lap notification:', error));
    }
    return count;
};
