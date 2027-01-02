/**
 * The fasting log's writers outside the three months' calendar: the daily fasting question (in-app card and the
 * iftar notification's buttons). Everything lands in the one log of threeMonths.ts, so a fast answered here shows
 * on the season calendar, and a missed Ramazan day goes to the kaza tracker's owed fasts.
 */
import { isViewAsActive } from '@/services/viewAsMode';
import {
    answerFast,
    dateKey,
    fastQuestionDay,
    FastMark,
    FastQuestionPrefs,
    loadThreeMonths,
    loadThreeMonthsOrThrow,
    nextFastMark,
    saveThreeMonths,
    syncKazaFast,
    ThreeMonthsState,
    withFastMark,
} from '@/services/threeMonths';
import { mergeFastLog, stableJson } from '@/services/fastingKazaMerge';
import { createSerialQueue } from '@/utils/serialQueue';
import {
    clearFastAnswers,
    fetchPrayerTimes,
    findPrayerDay,
    getFastAnswers,
    getNotificationSettings,
    isPrayerNotificationSupported,
    PrayerLocation,
} from '@/services/prayerTimes';
import { placeNow } from '@/utils/placeTime';

type Listener = (state: ThreeMonthsState) => void;
const listeners = new Set<Listener>();

/** Called with the new log whenever an answer is written, so open screens show it */
export const subscribeFastLog = (listener: Listener) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};

// Writes one after another: each reads the stored log, so two at once would lose one
const serial = createSerialQueue();

const publish = (state: ThreeMonthsState) => listeners.forEach(listener => listener(state));

/** Records the fasting question's answer for `day` */
export const recordFastAnswer = (day: Date, fasted: boolean) => serial(async () => {
    const result = answerFast(await loadThreeMonthsOrThrow(), day, fasted);
    await saveThreeMonths(result.state);
    await syncKazaFast(result.before, result.after);
    publish(result.state);
    return result.state;
});

/** Applies a change to the plans or the askFasts switch, stamping when they changed for the account sync */
export const changeFastLog = (change: (state: ThreeMonthsState) => ThreeMonthsState) => serial(async () => {
    const before = await loadThreeMonthsOrThrow();
    const next = change(before);
    const prefs = (s: ThreeMonthsState) => stableJson([s.plans, s.askFasts ?? null]);
    const state = prefs(next) === prefs(before) ? next : { ...next, prefsAt: Date.now() };
    await saveThreeMonths(state);
    publish(state);
    return state;
});

/** A tap on a calendar day: its next mark (see nextFastMark), with the kaza tracker's owed fasts kept in step */
export const toggleFastDay = (day: Date, ramadan: boolean) => serial(async () => {
    const current = await loadThreeMonthsOrThrow();
    const key = dateKey(day);
    const result = withFastMark(current, key, nextFastMark(current.fasts[key], ramadan));
    await saveThreeMonths(result.state);
    // A missed Ramazan day is owed: it goes to the kaza tracker, and leaves it when unmarked
    await syncKazaFast(result.before, result.after);
    publish(result.state);
    return result.state;
});

/**
 * Merges the account's copy of the log into the device's (see mergeFastLog). Marks that changed here move the kaza
 * tracker's owed fasts like a tap would, so the tracker's own merge that follows does not count them twice.
 */
export const mergeRemoteFastLog = (remote: ThreeMonthsState) => serial(async () => {
    const local = await loadThreeMonthsOrThrow();
    const { state, changes } = mergeFastLog(local, remote);
    if (stableJson(state) === stableJson(local)) return local;
    await saveThreeMonths(state);
    for (const change of changes) await syncKazaFast(change.before, change.after);
    publish(state);
    return state;
});

/** Takes the answers given on the iftar notification into the log */
export const importFastAnswers = () => serial(async () => {
    // While viewing as another user the log lives in memory only: the answers stay with the owner
    if (isViewAsActive()) return;
    const answers = getFastAnswers();
    if (!answers.length) return;
    let state = await loadThreeMonthsOrThrow();
    const changes: { before: FastMark | undefined; after: FastMark | undefined }[] = [];
    for (const answer of answers) {
        const [y, m, d] = answer.date.split('-').map(Number);
        if (!y || !m || !d) continue;
        const result = answerFast(state, new Date(y, m - 1, d), answer.fasted);
        state = result.state;
        changes.push({ before: result.before, after: result.after });
    }
    // Log first (a failed write leaves the answers pending), then the owed fasts, then the native answers
    await saveThreeMonths(state);
    for (const change of changes) await syncKazaFast(change.before, change.after);
    clearFastAnswers(answers.map(answer => answer.entry));
    publish(state);
});

/** Fasting mode and the Ramadan alerts come from the notification settings, which only the apps have */
export const loadFastQuestionPrefs = async (): Promise<FastQuestionPrefs> => {
    if (!isPrayerNotificationSupported()) return { fastingMode: false, ramadanAlerts: false };
    const settings = await getNotificationSettings();
    return { fastingMode: settings.fasting.mode, ramadanAlerts: settings.fasting.ramadan };
};

/** The place's date the fasting question asks about now, or null */
export const pendingFastQuestion = async (location: PrayerLocation, now = new Date()): Promise<Date | null> => {
    await importFastAnswers();
    const [state, prefs, times] = await Promise.all([
        loadThreeMonths(),
        loadFastQuestionPrefs(),
        fetchPrayerTimes(location),
    ]);
    const placeDate = placeNow(location.zone, now);
    return fastQuestionDay(placeDate, findPrayerDay(times, placeDate)?.aksam, state, prefs);
};
