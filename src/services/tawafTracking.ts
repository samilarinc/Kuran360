import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Location from 'expo-location';
import i18n from '@/i18n';
import { requestNotificationPermission } from '@/services/prayerTimes';
import { loadUmrahProgress, updateUmrahProgress } from '@/services/umrahProgress';
import { LAPS, TawafLap, TawafStatus, TawafTracker, TawafTrackerOptions } from '@/utils/tawafTracker';
import { TawafNative } from '../../modules/tawaf-tracker';

/**
 * Counts tawaf laps while the user walks, also with the screen off: modules/tawaf-tracker keeps the app running and
 * sends locations and motion, TawafTracker turns them into laps, and each one is stored and announced.
 */

export const isTawafTrackingSupported = !!TawafNative && !Platform.isTV;
/** The dev app can count laps around any spot, to try it out away from Mecca. */
export const canTestTawafTracking = isTawafTrackingSupported && Constants.expoConfig?.name === 'Kuran360 Dev';

/** Someone away from the mosque for this long is done or has gone elsewhere. */
const STOP_WHEN_FAR_MS = 5 * 60_000;

export type TawafTrackingError = 'denied' | 'imprecise' | 'failed' | 'far' | 'interrupted';

export interface TawafTracking {
    active: boolean;
    status: TawafStatus;
    /** Degrees counterclockwise from the Black Stone line; null while unknown. */
    position: number | null;
    error: TawafTrackingError | null;
}

const IDLE: TawafTracking = { active: false, status: 'locating', position: null, error: null };

let state = IDLE;
let tracker: TawafTracker | null = null;
let subscriptions: { remove: () => void }[] = [];
let starting = false;
/** The tracker's doubt is already stored with the count. */
let doubtStored = false;
/** Goes up with every stop, so that a start still waiting for something notices it was called off. */
let stops = 0;
const listeners = new Set<() => void>();

const setState = (change: Partial<TawafTracking>) => {
    state = { ...state, ...change };
    listeners.forEach(listener => listener());
};

export const getTawafTracking = () => state;
export const subscribeTawafTracking = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};

const release = () => {
    subscriptions.forEach(subscription => subscription.remove());
    subscriptions = [];
    tracker = null;
};

export const stopTawafTracking = async (error: TawafTrackingError | null = null) => {
    if (!TawafNative) return;
    stops++;
    release();
    setState({ ...IDLE, error });
    await Promise.all([
        TawafNative.stop(),
        updateUmrahProgress(progress => ({
            ...progress,
            tawafTracking: false,
            tawafUncertain: progress.tawafUncertain || error === 'interrupted',
        })),
    ]);
};

/** The app was closed while laps were being counted: says so instead of showing the old count as if nothing happened. */
export const checkInterruptedTracking = async () => {
    if (!TawafNative || state.active || starting) return;
    const { tawafTracking } = await loadUmrahProgress();
    if (tawafTracking && !state.active && !starting) await stopTawafTracking('interrupted');
};

const handleLap = async ({ uncertain }: TawafLap) => {
    const { tawafCount, tawafUncertain } = await updateUmrahProgress(progress => ({
        ...progress,
        tawafCount: Math.min(LAPS, progress.tawafCount + 1),
        tawafUncertain: progress.tawafUncertain || uncertain,
    }));
    // Stopped by hand in the meantime
    if (!tracker) return;
    if (tawafCount >= LAPS) {
        if (tawafUncertain) {
            TawafNative?.announce(i18n.t('tawafTracking.lapDone', { lap: tawafCount }), i18n.t('tawafTracking.checkCount'), 'uncertain');
        } else {
            TawafNative?.announce(i18n.t('tawafTracking.finishedTitle'), i18n.t('tawafTracking.finishedText'), 'finished');
        }
        await stopTawafTracking();
        return;
    }
    TawafNative?.announce(
        i18n.t('tawafTracking.lapDone', { lap: tawafCount }),
        i18n.t(tawafUncertain ? 'tawafTracking.checkCount' : 'tawafTracking.count', { count: tawafCount }),
        tawafUncertain ? 'uncertain' : 'lap',
    );
};

const update = (time: number, lap: TawafLap | null) => {
    if (!tracker) return;
    const { status, position, doubtful, farSince } = tracker;
    setState({ status, position });
    if (doubtful && !doubtStored) {
        doubtStored = true;
        updateUmrahProgress(progress => ({ ...progress, tawafUncertain: true }));
    }
    if (lap) handleLap(lap);
    if (farSince !== null && time - farSince > STOP_WHEN_FAR_MS) stopTawafTracking('far');
};

/**
 * `from`: the laps already done, 0 for a new tawaf. `aroundHere` counts around the current spot instead of the Kaaba
 * (dev app only).
 */
export const startTawafTracking = async (from: number, aroundHere = false) => {
    if (!TawafNative || state.active || starting) return;
    starting = true;
    const stopsBefore = stops;
    const calledOff = () => stops !== stopsBefore;
    try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!permission.granted) {
            setState({ ...IDLE, error: 'denied' });
            return;
        }
        if (calledOff()) return;
        if ((permission.android && permission.android.accuracy !== 'fine') || !TawafNative.isPrecise()) {
            setState({ ...IDLE, error: 'imprecise' });
            return;
        }
        // Without it the laps are still counted, just not shown outside the app
        await requestNotificationPermission().catch(() => false);
        if (calledOff()) return;

        let options: TawafTrackerOptions = { continuing: from > 0 };
        if (aroundHere) {
            const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.BestForNavigation });
            options = { ...options, center: coords, lineBearing: null };
        }
        if (calledOff()) return;
        await updateUmrahProgress(progress => ({
            ...progress,
            tawafCount: from === 0 ? 0 : progress.tawafCount,
            tawafUncertain: from > 0 && progress.tawafUncertain,
            tawafTracking: true,
        }));
        if (calledOff()) {
            await updateUmrahProgress(progress => ({ ...progress, tawafTracking: false }));
            return;
        }
        doubtStored = false;
        tracker = new TawafTracker(options);
        subscriptions = [
            TawafNative.addListener('onLocation', ({ time, latitude, longitude, accuracy }) =>
                update(time, tracker?.addLocation(time, { latitude, longitude }, accuracy) ?? null)),
            TawafNative.addListener('onMotion', ({ time, turn, steps, seconds }) =>
                update(time, tracker?.addMotion(time, turn, steps, seconds) ?? null)),
            TawafNative.addListener('onStopped', () => { stopTawafTracking('interrupted'); }),
        ];
        await TawafNative.start(i18n.t('tawafTracking.notificationTitle'), i18n.t('tawafTracking.count', { count: from }));
        if (calledOff()) {
            await TawafNative.stop();
            return;
        }
        setState({ ...IDLE, active: true });
    } catch (error) {
        console.error('Error starting tawaf tracking:', error);
        await stopTawafTracking('failed');
    } finally {
        starting = false;
    }
};

/** The user added a lap or took one back with the buttons. */
export const noteLapAddedByHand = () => tracker?.addedByHand();
export const noteLapRemovedByHand = () => tracker?.removedByHand();
