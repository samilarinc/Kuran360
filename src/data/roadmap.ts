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

export type PlanStatus = 'soon' | 'designing' | 'permission' | 'source';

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
            tr: 'Google Play\'de herkese açık sürüm, sık güncellemeler, yeni mealler ve tefsirler; üç aylar, Android Auto, TV, internetsiz dinleme ve umre rehberi.',
            en: 'Open to everyone on Google Play, frequent updates, new translations and tafsirs; the three holy months, Android Auto, TV, offline listening and an umrah guide.',
        },
        from: '2026-12-01',
        to: '',
    },
];

export const PLANS: RoadmapPlan[] = [
    {
        status: 'soon',
        area: 'dua',
        title: { tr: 'Tavaf ve Sa\'y Sayacı', en: 'Tawaf and sa\'y counter' },
        detail: {
            tr: 'Telefonun cebindeyken şavtları kendiliğinden sayan sayaç deneniyor.',
            en: 'A counter that counts the rounds by itself with the phone in your pocket is being tested.',
        },
    },
    {
        status: 'soon',
        area: 'dua',
        title: { tr: 'İhram Modu', en: 'Ihram mode' },
        detail: {
            tr: 'Umreyi başlatıp bitiren ihram düğmesi; yasaklar ve dualar kilit ekranında.',
            en: 'An ihram button that starts and ends the umrah, with the prohibitions and duas on the lock screen.',
        },
    },
    {
        status: 'soon',
        area: 'platform',
        title: { tr: "iPhone'a son yenilikler", en: 'The latest features on iPhone' },
        detail: {
            tr: "Kur'an ve Meal meali, Elmalılı'nın tam metni ve mağazayı beklemeyen güncellemeler iPhone'a da geliyor; yeni sürüm Apple incelemesinde.",
            en: "The Kur'an ve Meal translation, Elmalılı's full text and updates that don't wait for the store are coming to iPhone too; the new version is in Apple's review.",
        },
    },
    {
        status: 'designing',
        area: 'prayer',
        title: { tr: 'Yeni vakit uyarısı', en: 'A new prayer alert' },
        detail: {
            tr: 'Vakit girince gelen uyarı yeniden tasarlanıyor: Kıldım düğmesi ve tam ekran görünümle birlikte.',
            en: 'The alert at prayer time is being redesigned, with a Prayed button and a full-screen view.',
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
