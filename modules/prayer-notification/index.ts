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
    /**
     * Upcoming days by the place's date; `times` are the six "HH:mm" times as shown there ("24:39" comes after midnight),
     * `at` their instants in epoch millis, `info` the Hijri date under them; `fasting`: Ramadan, or fasting mode on.
     * The builds without readsInstants get no `at`, and `times` on the phone's clock.
     */
    days: { date: string; times: string[]; at?: number[]; info: string; ramadan: boolean; fasting?: boolean }[];
}

interface PrayerNotificationModule {
    start(configJson: string): Promise<void>;
    stop(): Promise<void>;
    /** Stores the times for the home screen widgets (they show them whether or not notifications are on) and updates them */
    setWidgetData(json: string): Promise<void>;
    /** Stores the verses for the verse widgets (a PrayerWidgetVerses) and updates them */
    setWidgetVerses(json: string): Promise<void>;
    /** There on the builds that take the instants of the times (`at` of a day), see HAS_INSTANTS_NATIVE */
    readsInstants?(): boolean;
    /** Android only: stores the calendar leaf widget's settings (a LeafWidgetSettings) and updates it */
    setLeafSettings?(json: string): Promise<void>;
    /** Android only, as all of the widget slots: the newest `engine` of a SlotDesign this build can draw */
    getSlotEngine?(): number;
    /** Stores the widget slots' designs (`{ designs: SlotDesign[] }`) and values (a SlotData); returns the ids of those it can draw */
    setSlots?(designsJson: string, dataJson: string): Promise<string[]>;
    getSlotWidgets?(): SlotWidget[];
    /** Gives a placed widget another design; its variables start over */
    setSlotDesign?(id: number, design: string): void;
    /** Asks to put a widget with this design on the home screen; false when the launcher can't */
    pinSlot?(slot: SlotSize, design: string): Promise<boolean>;
    /** The ones changed since the widget was placed */
    getSlotVariables?(id: number): Record<string, number>;
    setSlotVariables?(id: number, variables: Record<string, number>): void;
    /** Sets up the two blank Quick Settings tiles (a SlotTile[]) */
    setSlotTiles?(json: string): Promise<void>;
    /** Android 13+: asks to add a tile (0 or 1); true once it is in Quick Settings */
    requestSlotTile?(index: number): Promise<boolean>;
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

/** The blank widgets of Android, 2x2, 4x2, 2x4 and 4x4 until resized */
export type SlotSize = 'small' | 'wide' | 'tall' | 'large';

/** "#RRGGBB", "#AARRGGBB" or a name from the design's `colors`; a pair is for light and dark */
export type SlotColor = string | [light: string, dark: string];

/** Opens a page of the app (`open`, percent-encoded) or changes the widget's own variables; a list does all of it, with one `open` at most */
export type SlotAction = { open: string } | { add: string; by?: number; modulo?: number } | { reset: string };
export type SlotTap = SlotAction | SlotAction[];

type SlotAlign = 'start' | 'center' | 'end';
/** Needed for a value with `{name}` in it */
type SlotNumber = number | string;

type SlotComparison = [SlotNumber, SlotNumber] | [SlotNumber, '=' | '!=' | '<' | '<=' | '>' | '>=', SlotNumber];
/** Two of them are equal, or compared: as numbers when both are, else as text. In a list all must hold. */
export type SlotCondition = SlotComparison | SlotComparison[];

interface SlotNodeBase {
    /** In the design's units; as large as its content without one */
    width?: number | 'fill';
    height?: number | 'fill';
    /** In a row or column: its share of the room the others leave */
    weight?: number;
    /** Every side, [sides, top and bottom], or [left, top, right, bottom] */
    pad?: number | [number, number] | [number, number, number, number];
    fill?: SlotColor;
    stroke?: SlotColor;
    strokeWidth?: number;
    radius?: number;
    /** Shown only while it holds, e.g. ['{next}', 'Akşam'] or ['{count}', '>=', 33]; with `unless`, while it doesn't */
    when?: SlotCondition;
    unless?: SlotCondition;
    /** In the first 16 nodes that have one, hidden ones included */
    tap?: SlotTap;
    /** What a tap area says to a screen reader */
    description?: string;
}

interface SlotParent {
    alignX?: SlotAlign | 'between';
    alignY?: SlotAlign | 'between';
    children?: SlotNode[];
}

interface SlotTextLook {
    size?: number;
    /** Shrinks down to this to fit */
    minSize?: number;
    align?: SlotAlign;
    alignY?: SlotAlign;
    color?: SlotColor;
}

export type SlotNode = SlotNodeBase & (
    | ({ type: 'box' } & SlotParent)
    | ({ type: 'row' | 'column'; gap?: number } & SlotParent)
    /** `font`: 'bold', 'medium', 'arabic', 'meal', 'classic', 'gilded' or a font file's path */
    | ({ type: 'text'; text: string; font?: string; maxLines?: number; lineSpacing?: number } & SlotTextLook)
    /** These three run by themselves, in the system's font. Down to `to` (epoch millis), the next prayer without one */
    | ({ type: 'countdown'; to?: SlotNumber } & SlotTextLook)
    /** Up from `from` (epoch millis), the start of the current prayer's time without one */
    | ({ type: 'countup'; from?: SlotNumber } & SlotTextLook)
    /** The phone's time and 12 or 24 hours, or `zone`'s ("Asia/Riyadh"); `format`: DateFormat letters, a pair is for 12 and 24 hours */
    | ({ type: 'clock'; zone?: string; format?: string | [h12: string, h24: string] } & SlotTextLook)
    /** Files on the device; a pair is for light and dark */
    | { type: 'image'; src: string | [light: string, dark: string]; fit?: 'contain' | 'cover' }
    | { type: 'line'; color?: SlotColor; thickness?: number; vertical?: boolean }
    /** Filled from `min` (0) to `max` (100). With `{now}` in it, it is drawn again about every 15 minutes, or later */
    | { type: 'progress'; value: SlotNumber; min?: SlotNumber; max?: SlotNumber; color?: SlotColor; track?: SlotColor; thickness?: number; vertical?: boolean }
    | ({ type: 'ring'; value: SlotNumber; min?: SlotNumber; max?: SlotNumber; color?: SlotColor; track?: SlotColor; thickness?: number } & SlotParent)
    /** An SVG path in a square of `viewBox` units (24); outlined with a `strokeWidth` */
    | { type: 'icon'; path: string; viewBox?: number; color?: SlotColor }
);

/** `base`: the size in dp the design is made for; it grows and shrinks with the widget from there */
export interface SlotLook {
    base?: [width: number, height: number];
    root: SlotNode;
}

/** In place of the view's own look while the widget's size in dp is in these limits; the first that fits */
export interface SlotBreakpoint extends SlotLook {
    minWidth?: number;
    maxWidth?: number;
    minHeight?: number;
    maxHeight?: number;
}

/**
 * A look for the widget slots, drawn by SlotPainter.kt. Texts and values may hold `{name}`: a variable, a value from
 * SlotData, or one the widget knows itself (slotValues in PrayerWidgets.kt).
 */
export interface SlotDesign {
    id: string;
    /** The SLOT_ENGINE it needs, when it uses something newer than the first */
    engine?: number;
    colors?: Record<string, SlotColor>;
    /** Whole numbers each widget keeps for itself, with their first values; `daily`: starts over at midnight */
    variables?: Record<string, number | { first: number; daily: true }>;
    /** What the widget says to a screen reader */
    description?: string;
    /** The app page a tap outside the design's own tap areas opens */
    path?: string;
    views: Partial<Record<SlotSize, SlotLook & { sizes?: SlotBreakpoint[] }>>;
}

/** Values for every design: fixed ones, and ones that replace them from a time on (`at`, epoch millis) */
export interface SlotData {
    values?: Record<string, string | number>;
    timeline?: { at: number; values: Record<string, string | number> }[];
}

export interface SlotWidget {
    id: number;
    slot: SlotSize;
    /** '' before it is first drawn */
    design: string;
    /** In dp */
    width: number;
    height: number;
}

export interface SlotTile {
    label: string;
    /** An SVG path in a 24x24 box */
    icon: string;
    /** The app page it opens */
    path: string;
}

/**
 * Android and iOS; the desktop app has its own (index.web.ts). On iOS alerts are scheduled local notifications (at most 64 ahead,
 * topped up on start and whenever the app becomes active), there is no ongoing notification (isActive is
 * always false) and the widgets are a WidgetKit extension (targets/PrayerWidgets).
 */
export const PrayerNotification = requireOptionalNativeModule<PrayerNotificationModule>('PrayerNotification');
