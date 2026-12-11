/**
 * The fasting log's writers outside the three months' calendar: the daily fasting question (in-app card and the
 * iftar notification's buttons). Everything lands in the one log of threeMonths.ts, so a fast answered here shows
 * on the season calendar, and a missed Ramazan day goes to the kaza tracker's owed fasts.
 */
import {
    answerFast,
    fastQuestionDay,
    FastMark,
    FastQuestionPrefs,
    loadThreeMonths,
    saveThreeMonths,
    saveThreeMonthsOrThrow,
    syncKazaFast,
    ThreeMonthsState,
} from '@/services/threeMonths';
import {
    clearFastAnswers,
    fetchPrayerTimes,
    findPrayerDay,
    getFastAnswers,
    getNotificationSettings,
    isPrayerNotificationSupported,
    PrayerLocation,
} from '@/services/prayerTimes';

type Listener = (state: ThreeMonthsState) => void;
const listeners = new Set<Listener>();

/** Called with the new log whenever an answer is written, so open screens show it */
export const subscribeFastLog = (listener: Listener) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};

// Writes one after another: each reads the stored log, so two at once would lose one
let queue: Promise<unknown> = Promise.resolve();
const serial = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task, task);
    queue = run.catch(() => { });
    return run;
};

const publish = (state: ThreeMonthsState) => listeners.forEach(listener => listener(state));

/** Records the fasting question's answer for `day` */
export const recordFastAnswer = (day: Date, fasted: boolean) => serial(async () => {
    const result = answerFast(await loadThreeMonths(), day, fasted);
    await saveThreeMonths(result.state);
    await syncKazaFast(result.before, result.after);
    publish(result.state);
    return result.state;
});

/** Takes the answers given on the iftar notification into the log */
export const importFastAnswers = () => serial(async () => {
    const answers = getFastAnswers();
    if (!answers.length) return;
    let state = await loadThreeMonths();
    const changes: { before: FastMark | undefined; after: FastMark | undefined }[] = [];
    for (const answer of answers) {
        const [y, m, d] = answer.date.split('-').map(Number);
        if (!y || !m || !d) continue;
        const result = answerFast(state, new Date(y, m - 1, d), answer.fasted);
        state = result.state;
        changes.push({ before: result.before, after: result.after });
    }
    // Log first (a failed write leaves the answers pending), then the owed fasts, then the native answers
    await saveThreeMonthsOrThrow(state);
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

/** The day the fasting question asks about now at `location`, or null */
export const pendingFastQuestion = async (location: PrayerLocation, now = new Date()): Promise<Date | null> => {
    await importFastAnswers();
    const [state, prefs, times] = await Promise.all([
        loadThreeMonths(),
        loadFastQuestionPrefs(),
        fetchPrayerTimes(location).catch(() => null),
    ]);
    const aksam = times ? findPrayerDay(times, now)?.aksam : undefined;
    return fastQuestionDay(now, aksam, state, prefs);
};
