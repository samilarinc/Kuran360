import type { PrayerNotificationConfig, PrayerNotification as NativeModule } from '../../modules/prayer-notification';
import { DesktopAlert, desktopBridge } from '@/services/desktopBridge';

/**
 * The desktop app's stand-in for the phones' native notification module: plans the alerts here and hands them to
 * the app (desktop/alerts.js), which shows them also while its window is hidden in the tray.
 */

const PLAN_DAYS = 45;
/** The app can stay in the tray for weeks, with nothing else asking for a new plan */
const REPLAN_MS = 6 * 60 * 60 * 1000;
const [IMSAK, OGLE, AKSAM] = [0, 2, 4];
const FRIDAY = 5;

/** Same alerts as alertsOf in modules/prayer-notification (PrayerNotifier.kt and .swift), without the kaza questions */
export const planDesktopAlerts = (config: PrayerNotificationConfig, now: Date): DesktopAlert[] => {
    const until = now.getTime() + PLAN_DAYS * 24 * 60 * 60 * 1000;
    const alerts: DesktopAlert[] = [];
    for (const day of config.days) {
        const [year, month, date] = day.date.split('-').map(Number);
        const at = (index: number, minutesBefore: number) => {
            const [hours, minutes] = day.times[index].split(':').map(Number);
            return new Date(year, month - 1, date, hours, minutes - minutesBefore).getTime();
        };
        if (at(IMSAK, 24 * 60) > until) break;
        const add = (text: string, index: number, minutesBefore: number) => {
            const { sound } = config.alerts[index];
            alerts.push({
                at: at(index, minutesBefore),
                title: text.replace('%1', config.labels[index]).replace('%2', String(minutesBefore)),
                body: `${config.location}, ${day.times[index]}`,
                // One's own sound (an adhan) belongs to the time itself, not to a reminder before it
                sound: minutesBefore > 0 && sound !== 'silent' ? 'default' : sound,
            });
        };
        const cumaBefore = config.cuma.enabled && new Date(year, month - 1, date).getDay() === FRIDAY ? config.cuma.before : 0;
        config.alerts.forEach(({ atTime, before }, index) => {
            if (atTime) add(config.texts.alertAt, index, 0);
            // On Fridays the Cuma reminder replaces an öğle reminder set to the same time
            if (before > 0 && !(index === OGLE && before === cumaBefore)) add(config.texts.alertBefore, index, before);
        });
        if (cumaBefore > 0) add(config.texts.cuma, OGLE, cumaBefore);
        if ((day.ramadan && config.fasting.ramadan) || config.fasting.mode) {
            if (config.fasting.sahurBefore > 0) add(config.texts.sahur, IMSAK, config.fasting.sahurBefore);
            if (config.fasting.iftar) add(config.texts.iftar, AKSAM, 0);
        }
    }
    for (const { at, title, text } of config.reminders) alerts.push({ at, title, body: text, sound: 'default' });
    return alerts.filter(alert => alert.at > now.getTime() && alert.at <= until).sort((a, b) => a.at - b.at);
};

// Not "kuran360-…": the service worker clears its own old caches by that name
const SOUND_CACHE = 'alert-sounds';
const soundKey = (name: string) => `/alert-sounds/${name}`;
/** Addresses of the user's own sounds in this session, by name */
const soundUrls = new Map<string, string>();

/** The address of a sound in "Seslerim"; undefined when it is not there (any more) */
export const loadDesktopSound = async (name: string): Promise<string | undefined> => {
    if (!soundUrls.has(name)) {
        const stored = await (await caches.open(SOUND_CACHE)).match(soundKey(name));
        if (stored && !soundUrls.has(name)) soundUrls.set(name, URL.createObjectURL(await stored.blob()));
    }
    return soundUrls.get(name);
};

export const desktopSoundUrl = (name: string) => soundUrls.get(name) ?? '';

const loadAllSounds = async () => {
    const keys = await (await caches.open(SOUND_CACHE)).keys();
    await Promise.all(keys.map(({ url }) => loadDesktopSound(url.split('/').pop()!)));
};

type Module = NonNullable<typeof NativeModule>;

/** Null everywhere but in the desktop app from 1.0.3 on */
export const createDesktopPrayerNotification = (): Module | null => {
    const bridge = desktopBridge();
    const setAlerts = bridge?.setAlerts;
    if (!setAlerts) return null;
    loadAllSounds().catch(error => console.warn('Alert sounds could not be read:', error));

    let timer: ReturnType<typeof setInterval> | undefined;
    return {
        start: async configJson => {
            const config: PrayerNotificationConfig = JSON.parse(configJson);
            const plan = () => setAlerts(planDesktopAlerts(config, new Date()));
            clearInterval(timer);
            timer = setInterval(plan, REPLAN_MS);
            plan();
        },
        stop: async () => {
            clearInterval(timer);
            setAlerts([]);
        },
        importSound: async (uri, extension) => {
            const name = `${Date.now()}.${extension.replace(/[^a-z0-9]/gi, '') || 'mp3'}`;
            const blob = await (await fetch(uri)).blob();
            await (await caches.open(SOUND_CACHE)).put(soundKey(name), new Response(blob));
            await loadDesktopSound(name);
            return name;
        },
        deleteSound: name => {
            const url = soundUrls.get(name);
            if (url) URL.revokeObjectURL(url);
            soundUrls.delete(name);
            void caches.open(SOUND_CACHE).then(cache => cache.delete(soundKey(name)));
        },
        setWidgetData: async () => { },
        setWidgetVerses: async () => { },
        isActive: () => false,
        getMissedPrayers: () => [],
        makeUpPrayer: () => { },
        canScheduleExactAlarms: () => true,
        openExactAlarmSettings: () => { },
    };
};
