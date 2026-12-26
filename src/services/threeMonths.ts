/**
 * The three holy months (Recep, Şaban, Ramazan): where in the season today is, its kandil nights, the reading plan
 * that finishes the Quran by Kadir Gecesi, the fasts marked in it, and the fitre/zekat sums.
 * Dates follow the Hijri calendar of utils/hijriCalendar, which uses Diyanet's month starts once prayer times taught them.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { readStored } from '@/utils/readStored';
import { TOTAL_MUSHAF_PAGES } from '@/data/pageMapping';
import { g2jd, hijriToDate, hMonthLen, jd2h, SpecialDayId, specialDaysOfYear } from '@/utils/hijriCalendar';
import { updateKaza } from '@/services/kazaTracker';
import { notifyFastingKazaWrite } from '@/services/fastingKazaSignal';

/** Recep, Şaban, Ramazan */
export const SEASON_MONTHS = [7, 8, 9] as const;
export type SeasonMonth = typeof SEASON_MONTHS[number];
/** The card shows up this many days before 1 Recep */
export const PRE_SEASON_DAYS = 15;
export const SEASON_KANDILS: SpecialDayId[] = ['regaib', 'miraj', 'berat', 'qadr'];

export type SeasonPhase = 'soon' | 'season' | 'bayram';

export interface SeasonKandil {
    id: SpecialDayId;
    /** The Gregorian day the calendar marks */
    date: Date;
    /** The evening the night starts (the day before `date`) */
    startDate: Date;
    /** Days from today to its evening; 0 = tonight, negative = past */
    daysAway: number;
}

export interface Season {
    hijriYear: number;
    phase: SeasonPhase;
    /** Today's Hijri month and day; month is 6 before the season, 10 on bayram */
    month: number;
    day: number;
    monthLength: number;
    /** Days to 1 Recep while it is 'soon' */
    daysToStart: number;
    recepStart: Date;
    ramadanStart: Date;
    fitr: Date;
    kandils: SeasonKandil[];
    /** The next kandil whose night hasn't passed (tonight included) */
    next?: SeasonKandil;
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const shiftDays = (d: Date, days: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
/** Whole days from `a` to `b` (calendar days, time ignored) */
export const dayDiff = (a: Date, b: Date) =>
    Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);

export const dateKey = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const hijriOf = (d: Date) => jd2h(g2jd(d.getFullYear(), d.getMonth() + 1, d.getDate()));

/** The season today belongs to, or null outside it (from PRE_SEASON_DAYS before 1 Recep through Ramazan Bayramı's first day) */
export function seasonFor(now = new Date()): Season | null {
    const today = startOfDay(now);
    const [hy, hm, hd] = hijriOf(today);
    let year: number;
    let phase: SeasonPhase;
    if (hm >= 7 && hm <= 9) {
        year = hy;
        phase = 'season';
    } else if (hm === 10 && hd === 1) {
        year = hy;
        phase = 'bayram';
    } else if (hm === 6 && dayDiff(today, hijriToDate(hy, 7, 1)) <= PRE_SEASON_DAYS) {
        year = hy;
        phase = 'soon';
    } else {
        return null;
    }
    const recepStart = hijriToDate(year, 7, 1);
    const kandils = specialDaysOfYear(year)
        .filter(day => SEASON_KANDILS.includes(day.def.id))
        .map(day => {
            const startDate = shiftDays(day.date, -1);
            return { id: day.def.id, date: day.date, startDate, daysAway: dayDiff(today, startDate) };
        });
    return {
        hijriYear: year,
        phase,
        month: hm,
        day: hd,
        monthLength: hMonthLen(hy, hm),
        daysToStart: Math.max(0, dayDiff(today, recepStart)),
        recepStart,
        ramadanStart: hijriToDate(year, 9, 1),
        fitr: hijriToDate(year, 10, 1),
        kandils,
        next: kandils.find(k => k.daysAway >= 0),
    };
}

/** The next time a kandil night comes (tonight included), in or out of season */
export function nextKandil(id: SpecialDayId, now = new Date()): SeasonKandil | undefined {
    const today = startOfDay(now);
    const [hy] = hijriOf(today);
    for (const year of [hy, hy + 1]) {
        const day = specialDaysOfYear(year).find(d => d.def.id === id);
        if (!day) continue;
        const startDate = shiftDays(day.date, -1);
        const daysAway = dayDiff(today, startDate);
        if (daysAway >= 0) return { id, date: day.date, startDate, daysAway };
    }
    return undefined;
}

/** Gregorian days of a season month, day 1 first */
export const monthDays = (hijriYear: number, month: SeasonMonth): Date[] => {
    const start = hijriToDate(hijriYear, month, 1);
    return Array.from({ length: hMonthLen(hijriYear, month) }, (_, i) => shiftDays(start, i));
};

// ── Reading plan: the whole Quran by Kadir Gecesi ─────────────────────────────

export type PlanTarget = 'qadr' | 'ramadanEnd';

export interface ReadingPlan {
    /** The day it was started (YYYY-MM-DD) */
    startedAt: string;
    /** Finish by the Kadir night (default) or by the last day of Ramazan */
    target?: PlanTarget;
    /** The personal hatim the plan reads in */
    hatimId?: string;
}

/** The last day a plan may read on: the day the Kadir night begins in the evening, or Ramazan's last day */
export const planDeadline = (season: Season, target: PlanTarget = 'qadr'): Date | undefined =>
    target === 'ramadanEnd'
        ? shiftDays(season.fitr, -1)
        : season.kandils.find(k => k.id === 'qadr')?.startDate;

export interface PlanProgress {
    /** Page the schedule says to reach by the end of today */
    targetPage: number;
    /** Pages a day to keep the schedule */
    pagesPerDay: number;
    /** Days left until the Kadir night, today included */
    daysLeft: number;
    /** Pages ahead of the schedule (negative = behind) */
    ahead: number;
    done: boolean;
}

/**
 * Where the plan stands: the schedule spreads the mushaf evenly from the start day to its deadline (see
 * planDeadline), and `currentPage` (the last read page) is measured against it.
 */
export function planProgress(plan: ReadingPlan, currentPage: number, deadline: Date, now = new Date()): PlanProgress {
    const [y, m, d] = plan.startedAt.split('-').map(Number);
    const start = new Date(y, m - 1, d);
    const totalDays = Math.max(1, dayDiff(start, deadline) + 1);
    const elapsed = Math.min(totalDays, Math.max(1, dayDiff(start, now) + 1));
    const targetPage = Math.min(TOTAL_MUSHAF_PAGES, Math.ceil((TOTAL_MUSHAF_PAGES * elapsed) / totalDays));
    const daysLeft = Math.max(0, dayDiff(now, deadline) + 1);
    const pagesLeft = Math.max(0, TOTAL_MUSHAF_PAGES - currentPage);
    return {
        targetPage,
        pagesPerDay: daysLeft > 0 ? Math.ceil(pagesLeft / daysLeft) : pagesLeft,
        daysLeft,
        ahead: currentPage - targetPage,
        done: currentPage >= TOTAL_MUSHAF_PAGES,
    };
}

// ── Saved state ───────────────────────────────────────────────────────────────

export type FastMark = 'fasted' | 'missed';

/**
 * Kept under the three months' key, but it is the app's one fasting log: the season calendar, the daily
 * fasting question (in-app and on the iftar notification) and the kaza tracker's owed fasts all go through `fasts`.
 */
export interface ThreeMonthsState {
    /** Marked fasts by Gregorian day (YYYY-MM-DD) */
    fasts: Record<string, FastMark>;
    /** Reading plans by Hijri year */
    plans: Record<string, ReadingPlan>;
    /** Ask every evening whether the day was fasted, through Recep, Şaban and Ramazan */
    askFasts?: boolean;
    /** Days the fasting question was answered (YYYY-MM-DD), kept for a while: a voluntary day answered "no" has no mark */
    answered?: string[];
    /** When each day's mark last changed (ms), a cleared mark included, so the account sync keeps the later one */
    edited?: Record<string, number>;
    /** When the plans or askFasts last changed (ms), for the account sync */
    prefsAt?: number;
}

const KEY = 'threeMonths.v1';
const EMPTY: ThreeMonthsState = { fasts: {}, plans: {} };

/** Like loadThreeMonths, but a failed read rejects, for callers that write or send the log: empty would replace it */
export const loadThreeMonthsOrThrow = async (): Promise<ThreeMonthsState> =>
    ({ ...EMPTY, ...(await readStored(KEY) as ThreeMonthsState | null) });

export const loadThreeMonths = (): Promise<ThreeMonthsState> => loadThreeMonthsOrThrow().catch(() => EMPTY);

/** Rejects when the write fails, so that callers do not go on after it */
export const saveThreeMonths = async (state: ThreeMonthsState) => {
    await AsyncStorage.setItem(KEY, JSON.stringify(state));
    notifyFastingKazaWrite();
};

/** `state` with the day `key` marked `mark` (none clears it), its change time recorded */
export const withFastMark = (state: ThreeMonthsState, key: string, mark: FastMark | undefined, now = Date.now()) => {
    const before = state.fasts[key];
    const fasts = { ...state.fasts };
    if (mark) fasts[key] = mark;
    else delete fasts[key];
    const edited = before === mark ? state.edited : { ...state.edited, [key]: now };
    return { state: { ...state, fasts, ...(edited && { edited }) }, before, after: mark };
};

/**
 * The next mark of a day when tapped: a Ramazan day goes none → fasted → missed → none (a missed one is owed, so it
 * also counts as a kaza fast), a Recep or Şaban day (voluntary) only none ↔ fasted.
 */
export const nextFastMark = (current: FastMark | undefined, ramadan: boolean): FastMark | undefined => {
    if (!current) return 'fasted';
    if (current === 'fasted' && ramadan) return 'missed';
    return undefined;
};

/** Keeps the kaza tracker's owed fasts in step when a Ramazan day becomes or stops being missed */
export const syncKazaFast = async (before: FastMark | undefined, after: FastMark | undefined) => {
    const change = (after === 'missed' ? 1 : 0) - (before === 'missed' ? 1 : 0);
    if (!change) return;
    await updateKaza(counts => ({ ...counts, oruc: Math.max(0, counts.oruc + change) }));
};

/** How long answered days are remembered; the question only looks back one day */
const ANSWERED_KEEP_DAYS = 14;

/**
 * The fasting question's answer for `day`: fasted marks it, not fasted marks a Ramazan day missed (owed, so a kaza
 * fast) and clears a voluntary day. Returns the new state and the marks before and after, for syncKazaFast.
 */
export const answerFast = (state: ThreeMonthsState, day: Date, fasted: boolean, now = new Date()) => {
    const key = dateKey(day);
    const after: FastMark | undefined = fasted ? 'fasted' : isRamadanDate(day) ? 'missed' : undefined;
    const marked = withFastMark(state, key, after, now.getTime());
    const oldest = dateKey(shiftDays(now, -ANSWERED_KEEP_DAYS));
    const answered = [...(state.answered ?? []).filter(d => d >= oldest && d !== key), key];
    return { state: { ...marked.state, answered }, before: marked.before, after };
};

export const isRamadanDate = (day: Date) => hijriOf(day)[1] === 9;

export interface FastQuestionPrefs {
    /** Fasting mode (outside Ramadan): every day is a fasting day */
    fastingMode: boolean;
    /** The Ramadan sahur and iftar alerts are on */
    ramadanAlerts: boolean;
}

/** Whether the fasting question is asked about `day`: in fasting mode, in Ramadan with its alerts, and in the season while the calendar asks */
export const asksAboutFast = (day: Date, state: ThreeMonthsState, prefs: FastQuestionPrefs) => {
    if (prefs.fastingMode) return true;
    const month = hijriOf(day)[1];
    if (month === 9 && prefs.ramadanAlerts) return true;
    return !!state.askFasts && month >= 7 && month <= 9;
};

/**
 * The day the fasting question is about at `now`, or null: today once its iftar (`aksam`, "HH:mm") has come,
 * before that yesterday; only a fasting day not answered or marked yet. Without today's times only yesterday is asked.
 */
export function fastQuestionDay(now: Date, aksam: string | undefined, state: ThreeMonthsState, prefs: FastQuestionPrefs): Date | null {
    const today = startOfDay(now);
    let iftarCome = false;
    if (aksam) {
        const [h, m] = aksam.split(':').map(Number);
        iftarCome = now >= new Date(today.getFullYear(), today.getMonth(), today.getDate(), h, m);
    }
    const day = iftarCome ? today : shiftDays(today, -1);
    const key = dateKey(day);
    if (state.fasts[key] || state.answered?.includes(key)) return null;
    return asksAboutFast(day, state, prefs) ? day : null;
}

export const countFasts = (fasts: Record<string, FastMark>, days: Date[], mark: FastMark = 'fasted') =>
    days.filter(day => fasts[dateKey(day)] === mark).length;

// ── Fitre and zekat ───────────────────────────────────────────────────────────

/**
 * Diyanet's fitre for each Hijri year, in TL a person. It is announced before Ramazan each year: add the new year's
 * amount here then. Without it the screen asks for the amount.
 */
export const FITRE_AMOUNTS: Record<number, number> = {};

/** Gold nisab: 80.18 grams (20 miskal), as Diyanet takes it */
export const NISAB_GOLD_GRAMS = 80.18;
/** Zekat is at least a fortieth (2.5%); giving more is up to the giver */
export const ZAKAT_RATE = 1 / 40;
export const ZAKAT_RATE_STEP = 0.005;

export interface ZakatInput {
    cash: number;
    goldGrams: number;
    goldPrice: number;
    other: number;
    debts: number;
}

export const zakatFor = ({ cash, goldGrams, goldPrice, other, debts }: ZakatInput, rate = ZAKAT_RATE) => {
    const net = Math.max(0, cash + goldGrams * goldPrice + other - debts);
    const nisab = NISAB_GOLD_GRAMS * goldPrice;
    const due = goldPrice > 0 && net >= nisab;
    return { net, nisab, due, amount: due ? net * Math.max(ZAKAT_RATE, rate) : 0 };
};

const GRAMS_PER_TROY_OUNCE = 31.1034768;

const getJson = async (url: string) => {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
};

/**
 * Today's gram gold price in TL, from free sources that need no key: Truncgil's market data (the buying price,
 * what gold sells for), else the world price per ounce in dollars times the dollar rate. Null when both fail.
 */
export const fetchGoldPrice = async (): Promise<number | null> => {
    try {
        const data = await getJson('https://finans.truncgil.com/v4/today.json');
        const price = Number(data?.GRA?.Buying);
        if (price > 0) return price;
    } catch { /* falls through to the world price */ }
    try {
        const [gold, rates] = await Promise.all([
            getJson('https://api.gold-api.com/price/XAU'),
            getJson('https://open.er-api.com/v6/latest/USD'),
        ]);
        const price = (Number(gold?.price) / GRAMS_PER_TROY_OUNCE) * Number(rates?.rates?.TRY);
        return price > 0 ? price : null;
    } catch {
        return null;
    }
};
