import { requireOptionalNativeModule } from 'expo';

/** The prayer time notifications (alerts and the ongoing one) and the times they need; serialized to JSON for PrayerNotifier.kt. */
export interface PrayerNotificationConfig {
    location: string;
    /** Names of the six prayer times, imsak first */
    labels: string[];
    /** Title above the countdown, `%s` is replaced with the next prayer's name (e.g. "%s vaktine") */
    untilFormat: string;
    /** Whether the ongoing notification is on */
    ongoing: boolean;
    /** The ongoing notification's looks (ONGOING_NOTIFICATION_STYLES in src/services/prayerTimes.ts) */
    ongoingStyle: 'line' | 'simple' | 'simpleTimes' | 'classic' | 'gold';
    /** Short labels before the ongoing notification's countdown, imsak first ("Öğlene"); the widgets keep `untilFormat` */
    untilShort: string[];
    /**
     * On fasting days (Ramadan, or every day in fasting mode) the countdown to imsak and akşam is labelled as sahur and
     * iftar instead: the full title in place of `untilFormat` and the short label in place of `untilShort`
     */
    fastingUntil?: { sahur: string; iftar: string; sahurShort: string; iftarShort: string };
    /**
     * Per prayer, imsak first: alert when its time begins, and/or `before` minutes earlier (0 = no),
     * with `sound`: 'default', 'vibrate', 'silent' or a file name from importSound. Cuma, sahur and
     * iftar alerts use öğle's, imsak's and akşam's sound.
     */
    alerts: { atTime: boolean; before: number; sound: string }[];
    /** Fridays: remind `before` minutes before öğle; Android: put the ringer on vibrate from öğle for `silence` minutes (0 = off) */
    cuma: { enabled: boolean; before: number; silence?: number };
    /** Kaza tracking: "Kıldım" / "Kılmadım" buttons, and a reminder the next day for prayers answered "Kılmadım" */
    kaza: { enabled: boolean };
    /** Sahur (`sahurBefore` minutes before imsak, 0 = off) and iftar alerts: in Ramadan (`ramadan`) or every day (`mode`) */
    fasting: { ramadan: boolean; mode: boolean; sahurBefore: number; iftar: boolean };
    /** Kandil and blessed-day reminders, soonest first: epoch millis of the alert, with its translated title and text */
    reminders: { at: number; title: string; text: string }[];
    /** Android: show the alert when a prayer time begins full screen, over the lock screen */
    fullScreen: boolean;
    /**
     * Android: the morning alarm for the dawn prayer, `offset` minutes after imsak or before güneş (`anchor`),
     * ringing with `sound` ('alarm' for the system's alarm sound, or a file name from importSound) until it is
     * dismissed, snoozed for `snooze` minutes, or has rung for ten minutes
     */
    morningAlarm: { enabled: boolean; anchor: 'imsak' | 'gunes'; offset: number; sound: string; vibrate: boolean; snooze: number };
    /** Minutes of the kerahat windows */
    kerahat: { afterSunrise: number; beforeOgle: number; beforeAksam: number };
    /** Translated texts; `%1` is replaced with a prayer's name, `%2` with minutes */
    texts: {
        alertAt: string;
        alertBefore: string;
        cuma: string;
        kaza: string;
        sahur: string;
        iftar: string;
        prayed: string;
        notPrayed: string;
        madeUp: string;
        /** The fasting question's buttons on the iftar alert */
        fasted: string;
        notFasted: string;
        kerahat: string;
        /** Prayer names in kaza texts ("Sabah" instead of "İmsak") */
        kazaLabels: string[];
        /** The morning alarm's title */
        alarmTitle: string;
        /** The snooze button; `%2` is replaced with its minutes */
        snooze: string;
        /** Closes the full-screen alert and stops the morning alarm */
        dismiss: string;
    };
    /** Upcoming days; `times` are the six "HH:mm" times, `info` the Hijri date under them; `fasting`: Ramadan, or fasting mode on */
    days: { date: string; times: string[]; info: string; ramadan: boolean; fasting?: boolean }[];
}

interface PrayerNotificationModule {
    start(configJson: string): Promise<void>;
    stop(): Promise<void>;
    /** Stores the times for the home screen widgets (they show them whether or not notifications are on) and updates them */
    setWidgetData(json: string): Promise<void>;
    /** Stores the verses for the verse widgets (a PrayerWidgetVerses) and updates them */
    setWidgetVerses(json: string): Promise<void>;
    /** Android only: stores the calendar leaf widget's settings (a LeafWidgetSettings) and updates it */
    setLeafSettings?(json: string): Promise<void>;
    /** Whether the ongoing notification is on (always false on iOS, which has none) */
    isActive(): boolean;
    /** Copies a picked audio file into the sound library (on iOS converted to caf and cut to 30 seconds); returns the name to use as a prayer's `sound` */
    importSound(uri: string, extension: string): Promise<string>;
    deleteSound(name: string): void;
    /** The kaza list: prayers answered "Kılmadım" and not made up, as "yyyy-MM-dd:index" */
    getMissedPrayers(): string[];
    makeUpPrayer(date: string, index: number): void;
    /** Prayers of the last week answered on a notification or marked with markPrayed, as "yyyy-MM-dd:index" */
    getAnsweredPrayers?(): string[];
    /** Same as "Kıldım" on the prayer's notification */
    markPrayed?(date: string, index: number): void;
    /** Answers to the fasting question on the iftar alert, not taken by the app yet: "yyyy-MM-dd:1" fasted, "yyyy-MM-dd:0" not */
    getFastAnswers?(): string[];
    /** Forgets answers the app has taken into its fasting log */
    clearFastAnswers?(entries: string[]): void;
    canScheduleExactAlarms(): boolean;
    openExactAlarmSettings(): void;
    /** Android only: whether full-screen notifications may be shown (Android 14+ lets the user turn them off) */
    canUseFullScreenIntent?(): boolean;
    /** Android only: opens the full-screen notifications permission screen (Android 14+) */
    openFullScreenIntentSettings?(): void;
    /** iOS only: asks for permission to show alerts (the system asks once; later calls return the answer) */
    requestPermission?(): Promise<boolean>;
    /** iOS only: whether alerts may be shown */
    hasPermission?(): Promise<boolean>;
}

/** What the home screen widgets need: the times part of PrayerNotificationConfig. */
export type PrayerWidgetData = Pick<PrayerNotificationConfig, 'location' | 'labels' | 'untilFormat' | 'days' | 'fastingUntil'>;

/** What the verse widgets show: a pool they go through (a new verse each prayer time or tap), or one fixed verse. */
export interface PrayerWidgetVerses {
    mode: 'prayer' | 'tap' | 'fixed';
    /** A new pool id starts the widgets from the pool's first verse */
    poolId: string;
    /** "Tap for a new verse", shown in 'tap' mode */
    hint: string;
    /** The verse and combined widgets show the translation without the Arabic */
    mealOnly: boolean;
    verses: { surah: number; verse: number; ref: string; arabic: string; meal: string }[];
}

/** The calendar leaf widget; its leaves come from `url` (server/calendar-leaf). */
export interface LeafWidgetSettings {
    /** Ids from the server's catalog; an unknown one shows the first */
    style: string;
    card: string;
    /** The server has a daily card, so its widget joins the widget list */
    hasCards: boolean;
    /** The user tears off each day's leaf; otherwise it changes at midnight */
    tearByHand: boolean;
    url: string;
}

/**
 * Android and iOS; the desktop app has its own (index.web.ts). On iOS alerts are scheduled local notifications (at most 64 ahead,
 * topped up on start and whenever the app becomes active), there is no ongoing notification (isActive is
 * always false) and the widgets are a WidgetKit extension (targets/PrayerWidgets).
 */
export const PrayerNotification = requireOptionalNativeModule<PrayerNotificationModule>('PrayerNotification');
