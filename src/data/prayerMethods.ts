/**
 * The prayer time methods the app can calculate. The numbers were measured in January 2027 against timetables the
 * institutions publish; `sources` has them and the written rules. Names are in the locales: prayerMethods.names and .countries.
 */

export type PrayerName = 'imsak' | 'gunes' | 'ogle' | 'ikindi' | 'aksam' | 'yatsi';
export type Rounding = 'nearest' | 'up' | 'down';
type PerPrayer<T> = Record<PrayerName, T>;

export const TWO_SEVENTHS = 2 / 7;

export type PrayerMethodId =
    | 'diyanet' | 'turkiyeTakvimi' | 'ummAlQura' | 'egypt' | 'karachi' | 'mwl'
    | 'isna' | 'tehran' | 'najaf' | 'kemenag' | 'jakim' | 'morocco';

export interface PrayerMethod {
    /** 'diyanet': the steps and margins are in diyanetCalc.ts, the angles here are only for showing */
    calculation: 'angles' | 'diyanet';
    /** Degrees of the sun below the horizon */
    fajrAngle: number;
    /** Fajr with the sun where it stands at 24:00 UTC that day, not at fajr itself: what the institution's tables do */
    fajrSunAtDayEnd?: boolean;
    /** null: isha is not given by an angle, or not at all */
    ishaAngle: number | null;
    /** Isha this many minutes after the printed maghrib; `ramadan` by the Umm al-Qura calendar */
    ishaMinutes?: { usual: number; ramadan: number };
    /** null: maghrib is sunset */
    maghribAngle: number | null;
    /** How much longer than at noon the shadow is at asr, in lengths of its object; null: no asr */
    asrFactor: 1 | 2 | typeof TWO_SEVENTHS | null;
    /** Minutes added before rounding; null: no such time */
    margins: PerPrayer<number | null>;
    rounding: PerPrayer<Rounding | null>;
    /** Altitude of the sun's centre at sunrise and sunset where it is not the usual -0.833° */
    horizon?: number;
    /** How sunrise and sunset change with the place's height */
    height?: { rule: 'dip'; degreesPerRootMetre: number } | { rule: 'highland'; from: number; horizon: number };
    /**
     * A caution added to every margin, away from noon: the minutes the sun needs to sink `depth` degrees below the
     * horizon on the shortest day. Measured in `country` only, so there are no times elsewhere.
     */
    temkin?: { depth: number; country: string };
    /** What gives fajr and isha on nights that don't get dark enough; without a rule they are null then */
    highLatitude?:
        /** Fajr this share of the night before sunrise, once its angle comes less than `from` minutes after midnight or never */
        | { rule: 'fajrNightShare'; share: number; from: number }
        /** The same share of the night as on that day at `latitude`, for places between `from` and `to` */
        | { rule: 'referenceLatitude'; latitude: number; from: number; to: number };
    /** Times the institution doesn't print and the app has no rule for */
    missing: PrayerName[];
    /** Times it doesn't print either, worked out from a ruling in `sources` */
    unprinted?: PrayerName[];
    evidence: {
        /** 'timetable': measured against the institution's tables; 'rule': only its written rule was found */
        level: 'timetable' | 'rule';
        seasons: 'fullYear' | 'several' | 'one' | 'none';
    };
    /** ISO 3166: where the authority, or the largest body found, uses it */
    countries: string[];
    /** Where some mosques use it or it is only said to be used */
    alsoUsedIn: string[];
    sources: string[];
}

const all = <T>(value: T): PerPrayer<T> => ({ imsak: value, gunes: value, ogle: value, ikindi: value, aksam: value, yatsi: value });

export const PRAYER_METHODS: Record<PrayerMethodId, PrayerMethod> = {
    diyanet: {
        calculation: 'diyanet',
        fajrAngle: 18,
        ishaAngle: 17, // 16 in the north and in some countries, see diyanetCalc.ts
        maghribAngle: null,
        asrFactor: 1,
        margins: { imsak: 0, gunes: -7, ogle: 5, ikindi: 4, aksam: 7, yatsi: 0 },
        rounding: all('nearest'),
        missing: [],
        evidence: { level: 'timetable', seasons: 'fullYear' },
        countries: ['TR', 'AL', 'AT', 'DE', 'SE'],
        alsoUsedIn: ['BE', 'DK', 'FR', 'JP', 'NL', 'NO'],
        sources: [
            'https://namazvakitleri.diyanet.gov.tr/',
            'https://kurul.diyanet.gov.tr/tr/duyuru/final-declaration-of-the-international-congress-for-prayer/0193c03a-b64f-7d90-fa67-7ea9abc7410d',
            'https://www.islamiskaforbundet.se/bonetiders-kalla',
        ],
    },
    turkiyeTakvimi: {
        calculation: 'angles',
        fajrAngle: 19,
        ishaAngle: 17,
        maghribAngle: null,
        asrFactor: 1,
        // Found from ten of its yearly tables: a minute more at sunrise and two at sunset, from the bare horizon
        margins: { imsak: 0, gunes: -1, ogle: 0, ikindi: 0, aksam: 2, yatsi: 0 },
        rounding: all('nearest'),
        horizon: 0,
        temkin: { depth: 1 + 50 / 60, country: 'TR' },
        missing: [],
        evidence: { level: 'timetable', seasons: 'fullYear' },
        countries: [],
        alsoUsedIn: ['TR'],
        sources: [
            'https://namazvakti.com/XML.php?cityID=16741',
            'https://praytimes.net/documents/Muhim.TenbihNV.pdf',
            'https://namazvakti.com/documents/VakitlerinAciklamalari.pdf',
        ],
    },
    ummAlQura: {
        calculation: 'angles',
        fajrAngle: 18.5,
        fajrSunAtDayEnd: true, // without it fajr drifts by up to a minute in Makkah and three in London over the year
        ishaAngle: null,
        ishaMinutes: { usual: 90, ramadan: 120 },
        maghribAngle: null,
        asrFactor: 1,
        margins: all(0),
        rounding: { imsak: 'up', gunes: 'down', ogle: 'up', ikindi: 'up', aksam: 'up', yatsi: 'nearest' },
        // Found from its tables for London, Paris, Berlin and Ushuaia: 110-130 nights a year, none more than a minute off
        highLatitude: { rule: 'fajrNightShare', share: 0.3234, from: 113 },
        missing: [],
        evidence: { level: 'timetable', seasons: 'fullYear' },
        countries: ['SA'],
        alsoUsedIn: [],
        sources: ['https://www.ummulqura.org.sa', 'https://umqserv.kacst.gov.sa/'],
    },
    egypt: {
        calculation: 'angles',
        fajrAngle: 19.5,
        ishaAngle: 17.5,
        maghribAngle: null,
        asrFactor: 1,
        margins: all(0),
        rounding: all('nearest'),
        missing: [],
        evidence: { level: 'timetable', seasons: 'fullYear' },
        countries: ['EG'],
        alsoUsedIn: [],
        sources: ['https://www.esa.gov.eg/monthlymwaket.aspx', 'https://www.dar-alifta.org/ar/fatwa/details/13816'],
    },
    karachi: {
        calculation: 'angles',
        fajrAngle: 18,
        ishaAngle: 18,
        maghribAngle: null,
        asrFactor: 2,
        margins: all(0),
        rounding: all('nearest'),
        missing: [],
        evidence: { level: 'timetable', seasons: 'several' },
        countries: ['PK'],
        alsoUsedIn: ['AF', 'IN'],
        sources: [
            'https://www.banuri.edu.pk/namaz-times',
            'https://cdn.banuri.edu.pk/banuri-panel/cdn/pdf/2020/04/20200427120241_2430.pdf',
        ],
    },
    mwl: {
        calculation: 'angles',
        fajrAngle: 18,
        ishaAngle: 17,
        maghribAngle: null,
        asrFactor: 1,
        // The 1986 resolution has 2 minutes of caution; the timetables that follow it are printed without them
        margins: all(0),
        rounding: all('nearest'),
        // Written in the resolution; no timetable that applies it was found
        highLatitude: { rule: 'referenceLatitude', latitude: 45, from: 48, to: 66 },
        missing: [],
        evidence: { level: 'timetable', seasons: 'fullYear' },
        countries: ['KR', 'SY'],
        alsoUsedIn: ['BR', 'ES', 'FI', 'IE', 'JP', 'ZA'],
        sources: [
            'https://fiqh.islamonline.net/en/praying-and-fasting-at-high-latitudes/',
            'http://www.koreaislam.org/en/prayer-times/?uid=7637&mod=document',
        ],
    },
    isna: {
        calculation: 'angles',
        fajrAngle: 15,
        ishaAngle: 15,
        maghribAngle: null,
        asrFactor: 1,
        // The council states no minutes; the two mosques measured add 2 or 3 of their own
        margins: all(0),
        rounding: all('nearest'),
        missing: [],
        evidence: { level: 'rule', seasons: 'none' },
        countries: ['US'],
        alsoUsedIn: [],
        sources: ['https://fiqhcouncil.org/the-suggested-calculation-method-for-fajr-and-isha/'],
    },
    tehran: {
        calculation: 'angles',
        fajrAngle: 17.7,
        ishaAngle: null,
        maghribAngle: 4.5,
        asrFactor: null,
        margins: { ...all(0), ikindi: null, yatsi: null },
        rounding: { ...all('nearest' as const), ikindi: null, yatsi: null },
        missing: ['ikindi', 'yatsi'],
        evidence: { level: 'timetable', seasons: 'one' },
        countries: ['IR'],
        alsoUsedIn: [],
        sources: ['https://www.khabaronline.ir/news/86445/', 'https://fararu.com/fa/news/398242/'],
    },
    najaf: {
        calculation: 'angles',
        fajrAngle: 18,
        // Sistani's rulings 504 and 505: the best time of asr begins when the shadow has grown by two sevenths of its object,
        // that of isha when the redness has left the west. 14° for that is the usual reckoning, not a number of the office
        ishaAngle: 14,
        maghribAngle: 4,
        asrFactor: TWO_SEVENTHS,
        margins: all(0),
        rounding: all('nearest'),
        missing: [],
        unprinted: ['ikindi', 'yatsi'],
        evidence: { level: 'timetable', seasons: 'several' },
        // That Najaf's table is the usual one in Iraq is only inferred; there is a separate Sunni timetable
        countries: [],
        alsoUsedIn: ['IQ'],
        sources: ['https://www.sistani.org/arabic/archive/26953/', 'https://www.sistani.org/arabic/book/23720/4623/'],
    },
    kemenag: {
        calculation: 'angles',
        fajrAngle: 20,
        ishaAngle: 18,
        maghribAngle: null,
        asrFactor: 1,
        margins: { imsak: 2, gunes: -2, ogle: 3, ikindi: 2, aksam: 2, yatsi: 2 },
        rounding: { ...all('up' as const), gunes: 'down' },
        horizon: -1,
        // Of 21 cities, the ten at 571 m and higher have the sun at 2°, the ten up to 452 m at 1°; Bogor (245 m) has 2°
        height: { rule: 'highland', from: 500, horizon: -2 },
        missing: [],
        evidence: { level: 'timetable', seasons: 'fullYear' },
        countries: ['ID'],
        alsoUsedIn: [],
        sources: [
            'https://api.myquran.com/v2/sholat/jadwal/1301/2026/01',
            'https://www.nu.or.id/nasional/kemenag-kriteria-waktu-subuh-20-derajat-benar-secara-fiqih-dan-sains-fDnQZ',
        ],
    },
    jakim: {
        calculation: 'angles',
        fajrAngle: 18,
        ishaAngle: 18,
        maghribAngle: null,
        asrFactor: 1,
        margins: { imsak: 0, gunes: -0.9, ogle: 2, ikindi: 1, aksam: 1, yatsi: 1 },
        rounding: { ...all('up' as const), gunes: 'nearest' },
        missing: [],
        evidence: { level: 'timetable', seasons: 'fullYear' },
        countries: ['MY'],
        alsoUsedIn: [],
        sources: [
            'https://www.e-solat.gov.my/',
            'https://ifatwa.kedah.gov.my/wp-content/uploads/2022/08/1-PENENTUAN-AWAL-WAKTU-SOLAT-SUBUH-DI-NEGERI-KEDAH.pdf',
        ],
    },
    morocco: {
        calculation: 'angles',
        fajrAngle: 19,
        ishaAngle: 17,
        maghribAngle: null,
        asrFactor: 1,
        margins: { imsak: 0, gunes: -2.75, ogle: 5, ikindi: 0, aksam: 3.75, yatsi: 0 },
        rounding: { ...all('nearest' as const), imsak: 'down' },
        // A fit over 46 of its cities from the sea to 1460 m: a minute off is usual, two or three happen near mountains
        height: { rule: 'dip', degreesPerRootMetre: 0.0225 },
        missing: [],
        evidence: { level: 'timetable', seasons: 'fullYear' },
        countries: ['MA'],
        alsoUsedIn: ['EH'],
        sources: ['https://www.habous.gov.ma/', 'https://github.com/ZakariaMahmoud/Morocco-Prayer-Times-API'],
    },
};

export const PRAYER_METHOD_IDS = Object.keys(PRAYER_METHODS) as PrayerMethodId[];
