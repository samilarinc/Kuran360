/**
 * The app's road so far and what comes next, shown on the Roadmap screen (opened from About). Only the big steps:
 * every milestone has the date and commit it landed in (github.com/samilarinc/Kuran360). docs/roadmap.html is the
 * developer's version of the same page; add a milestone or flip a plan in both.
 */
import MILESTONE_DATA from './roadmap.json';

export type RoadmapLang = 'tr' | 'en';
type Text = Record<RoadmapLang, string>;

export type RoadmapArea =
    | 'quran' | 'listening' | 'prayer' | 'calendar' | 'tafsir' | 'dua' | 'account' | 'platform' | 'design' | 'infra';

export interface RoadmapMilestone {
    /** YYYY-MM-DD, the commit's date */
    date: string;
    commit: string;
    area: RoadmapArea;
    tr: { title: string; detail: string };
    en: { title: string; detail: string };
}

export interface RoadmapPhase {
    number: number;
    name: Text;
    text: Text;
    from: string;
    /** Empty while the phase is running */
    to: string;
}

export type PlanStatus = 'testing' | 'soon' | 'designing' | 'permission' | 'source';

export interface RoadmapPlan {
    status: PlanStatus;
    area: RoadmapArea;
    title: Text;
    detail: Text;
}

export const REPO_COMMIT_URL = 'https://github.com/samilarinc/Kuran360/commit/';

export const MILESTONES = MILESTONE_DATA as RoadmapMilestone[];

export const PHASES: RoadmapPhase[] = [
    {
        number: 1,
        name: { tr: 'Temel okuma uygulaması', en: 'A reading app' },
        text: {
            tr: "Kur'an metni, karanlık tema, dinleme, arama, Google ile giriş ve ayet paylaşma.",
            en: 'The Quran text, a dark theme, listening, search, Google sign-in and verse sharing.',
        },
        from: '2025-08-03',
        to: '2025-12-15',
    },
    {
        number: 2,
        name: { tr: 'İbadet araçları ve Android', en: 'Worship tools and Android' },
        text: {
            tr: 'Android uygulaması; hatim, namaz vakitleri, hutbe, umre, internetsiz kullanım ve Hicri takvim.',
            en: 'The Android app; hatim, prayer times, sermons, umrah, offline use and the Hijri calendar.',
        },
        from: '2025-12-16',
        to: '2026-07-31',
    },
    {
        number: 3,
        name: { tr: 'Yeniden kuruluş ve akıllı özellikler', en: 'Rebuilt, and smarter' },
        text: {
            tr: 'İki dil ve Mushaf görünümü; telefonda çalışan ayet tanıma ve konu araması, widget\'lar, vakit bildirimleri, zikirmatik ve dualar.',
            en: 'Two languages and the Mushaf view; verse recognition and topic search on the phone, widgets, prayer alerts, a dhikr counter and duas.',
        },
        from: '2026-08-01',
        to: '2026-10-31',
    },
    {
        number: 4,
        name: { tr: 'Tefsir, yeni tasarım ve iPhone', en: 'Tafsir, a new look and iPhone' },
        text: {
            tr: 'Tefsir bölümü, mürekkep yeşili ve yaldızlı yeni tasarım, iPhone uygulaması, kilit ekranından dinleme ve Kur\'an\'daki dualar.',
            en: 'The tafsir section, the new ink-green and gilded look, the iPhone app, listening from the lock screen and the duas of the Quran.',
        },
        from: '2026-11-01',
        to: '2026-11-30',
    },
    {
        number: 5,
        name: { tr: 'Mağazalarda', en: 'In the stores' },
        text: {
            tr: 'Google Play\'de herkese açık sürüm, sık güncellemeler, yeni mealler ve tefsirler; üç aylar, Android Auto, TV, internetsiz dinleme, umre rehberi, hadisler ve bilgisayar uygulaması.',
            en: 'Open to everyone on Google Play, frequent updates, new translations and tafsirs; the three holy months, Android Auto, TV, offline listening, an umrah guide, hadiths and a desktop app.',
        },
        from: '2026-12-01',
        to: '',
    },
];

export const PLANS: RoadmapPlan[] = [
    {
        status: 'testing',
        area: 'listening',
        title: { tr: 'Kontrol Panelinde Ayet Shazam', en: 'Verse Shazam in Quick Settings' },
        detail: {
            tr: "Android'de kontrol panelindeki tuşa dokununca, uygulamayı açmadan okunan ayet bulunacak. Yeni Android sürümüyle denenecek.",
            en: 'On Android, a Quick Settings tile will find the verse being recited without opening the app. To be tested with the next Android version.',
        },
    },
    {
        status: 'permission',
        area: 'dua',
        title: { tr: 'Tam Hadis Kitapları', en: 'Complete Hadith Books' },
        detail: {
            tr: 'Büyük hadis kitaplarının tamamı için güvenilir bir Türkçe çevirinin yayın izni bekleniyor.',
            en: 'Permission is awaited to publish a reliable Turkish translation of the major hadith books in full.',
        },
    },
    {
        status: 'permission',
        area: 'tafsir',
        title: { tr: 'Klasik tefsirler', en: 'The classical tafsirs' },
        detail: {
            tr: "Sa'dî, Celâleyn, İbn Kesîr, Taberî ve Kurtubî tefsirleri hazır; yayın izinleri bekleniyor.",
            en: "The tafsirs of Sa'di, Jalalayn, Ibn Kathir, Tabari and Qurtubi are ready, waiting for permission to publish.",
        },
    },
    {
        status: 'source',
        area: 'tafsir',
        title: { tr: "Hülâsatü'l-Beyân", en: "Hulasat al-Bayan" },
        detail: {
            tr: 'Mehmed Vehbi Efendi\'nin tefsiri için okunabilir bir dijital metin aranıyor.',
            en: "A readable digital text of Mehmed Vehbi Efendi's tafsir is being sought.",
        },
    },
];
