/**
 * The app's road so far and what comes next, shown on the Roadmap screen (opened from About). Only the big steps:
 * every milestone has the date and commit it landed in (github.com/samilarinc/Kuran360). New work is written among the
 * plans first and built from there; once it ships, the plan becomes a milestone.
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

export type PlanStatus = 'testing' | 'soon' | 'designing' | 'planned' | 'permission' | 'source';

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
        name: { tr: 'Temel Okuma Uygulaması', en: 'A Reading App' },
        text: {
            tr: "Kur'an metni, karanlık tema, dinleme, arama, Google ile giriş ve ayet paylaşma.",
            en: 'The Quran text, a dark theme, listening, search, Google sign-in and verse sharing.',
        },
        from: '2025-08-03',
        to: '2025-12-15',
    },
    {
        number: 2,
        name: { tr: 'İbadet Araçları ve Android', en: 'Worship Tools and Android' },
        text: {
            tr: 'Android uygulaması; hatim, namaz vakitleri, hutbe, umre, internetsiz kullanım ve Hicri takvim.',
            en: 'The Android app; hatim, prayer times, sermons, umrah, offline use and the Hijri calendar.',
        },
        from: '2025-12-16',
        to: '2026-07-31',
    },
    {
        number: 3,
        name: { tr: 'Yeniden Kuruluş ve Akıllı Özellikler', en: 'Rebuilt, and Smarter' },
        text: {
            tr: 'İki dil ve Mushaf görünümü; telefonda çalışan ayet tanıma ve konu araması, widget\'lar, vakit bildirimleri, zikirmatik ve dualar.',
            en: 'Two languages and the Mushaf view; verse recognition and topic search on the phone, widgets, prayer alerts, a dhikr counter and duas.',
        },
        from: '2026-08-01',
        to: '2026-10-31',
    },
    {
        number: 4,
        name: { tr: 'Tefsir, Yeni Tasarım ve iPhone', en: 'Tafsir, a New Look and iPhone' },
        text: {
            tr: 'Tefsir bölümü, mürekkep yeşili ve yaldızlı yeni tasarım, iPhone uygulaması, kilit ekranından dinleme ve Kur\'an\'daki dualar.',
            en: 'The tafsir section, the new ink-green and gilded look, the iPhone app, listening from the lock screen and the duas of the Quran.',
        },
        from: '2026-11-01',
        to: '2026-11-30',
    },
    {
        number: 5,
        name: { tr: 'Mağazalarda', en: 'In the Stores' },
        text: {
            tr: 'Google Play\'de herkese açık sürüm, sık güncellemeler, yeni mealler ve tefsirler; üç aylar, Android Auto, TV, internetsiz dinleme, umre rehberi, hadisler ve bilgisayar uygulaması.',
            en: 'Open to everyone on Google Play, frequent updates, new translations and tafsirs; the three holy months, Android Auto, TV, offline listening, an umrah guide, hadiths and a desktop app.',
        },
        from: '2026-12-01',
        to: '2026-12-31',
    },
    {
        number: 6,
        name: { tr: 'İleri Seviye', en: 'Going Further' },
        text: {
            tr: 'Dünyanın her yeri için telefonda hesaplanan namaz vakitleri, güneşle anlatılan ezan, internetsiz Mekke ve Medine haritası, umrede yardım ve namaz takibi.',
            en: 'Prayer times calculated on the phone for anywhere in the world, the adhan explained by the sun, an offline map of Mecca and Medina, help during umrah and a prayer log.',
        },
        from: '2027-01-01',
        to: '',
    },
];

export const PLANS: RoadmapPlan[] = [
    {
        status: 'testing',
        area: 'prayer',
        title: { tr: 'Dünyanın Her Yerinde Namaz Vakti', en: 'Prayer Times Anywhere in the World' },
        detail: {
            tr: 'Vakitler telefonda hesaplanacak, internetsiz de hazır olacak. 63 bin şehir, 12 hesaplama yöntemi, yöntemlerin karşılaştırması ve ayrı bir ikindi ayarı.',
            en: 'Times will be calculated on the phone and ready without internet. 63,000 cities, 12 calculation methods, a comparison of them and a separate asr setting.',
        },
    },
    {
        status: 'soon',
        area: 'listening',
        title: { tr: 'Hızlı Panelde Ayet Shazam', en: 'Verse Shazam in Quick Settings' },
        detail: {
            tr: 'Android\'in yeni sürümüyle geliyor: kutucuğa dokununca uygulamayı açmadan okunan ayeti buluyor. "Hey Google" ile sure açtırmak da bu sürümde.',
            en: 'Coming with the next Android version: a tile finds the verse being recited without opening the app. Asking "Hey Google" to play a surah comes with it.',
        },
    },
    {
        status: 'designing',
        area: 'prayer',
        title: { tr: 'Güneş ve Ezan', en: 'The Sun and the Adhan' },
        detail: {
            tr: 'Güneşi parmağınızla kaydırıp her vaktin neden o saatte girdiğini gökyüzünde ve gölgede göreceksiniz.',
            en: 'Drag the sun and see in the sky and the shadow why each prayer begins when it does.',
        },
    },
    {
        status: 'designing',
        area: 'dua',
        title: { tr: 'Çevrimdışı Mekke ve Medine Haritası', en: 'Offline Map of Mecca and Medina' },
        detail: {
            tr: 'Oteller, mescit kapıları ve tuvaletler internetsiz aranacak. Yürüyerek ve arabayla yol tarifi, tek dokunuşla otele dönüş.',
            en: 'Search hotels, mosque gates and toilets without internet. Directions on foot and by car, and the way back to your hotel in one tap.',
        },
    },
    {
        status: 'planned',
        area: 'prayer',
        title: { tr: 'Daha Çok Hesaplama Yöntemi', en: 'More Calculation Methods' },
        detail: {
            tr: 'Necef ve Tahran seçilebilecek. Körfez ülkeleri, Balkanlar, Orta Asya, Güneydoğu Asya ve Afrika takvimleri sırayla eklenecek.',
            en: 'Najaf and Tehran will be selectable. The timetables of the Gulf, the Balkans, Central Asia, Southeast Asia and Africa will follow.',
        },
    },
    {
        status: 'planned',
        area: 'dua',
        title: { tr: 'Umrede Yardım', en: 'Help During Umrah' },
        detail: {
            tr: 'Kaybolanlar için Arapça otel kartı, acil numaralar, ziyaret yerleri ve Mekke otobüsleri.',
            en: 'An Arabic hotel card for anyone lost, emergency numbers, places to visit and the buses of Mecca.',
        },
    },
    {
        status: 'planned',
        area: 'prayer',
        title: { tr: 'Namaz Takibi', en: 'Prayer Log' },
        detail: {
            tr: 'Kıldığınız namazları işaretleyip geçmişinizi göreceksiniz. Kadınlar için özel gün modu, kaza borcu için bitiş tarihi.',
            en: 'Mark the prayers you have prayed and look back on them. A mode for women\'s special days, and an end date for make-up prayers.',
        },
    },
    {
        status: 'planned',
        area: 'prayer',
        title: { tr: 'Her Vakitte Sessiz Telefon', en: 'Silent Phone at Every Prayer' },
        detail: {
            tr: 'Bugün yalnız cumada olan sessize alma beş vakte gelecek. Ezan bildirimini engelleyen ayarları bulan bir kontrol de eklenecek.',
            en: 'Silencing, now only for Friday prayer, will cover all five prayers. A check will find the settings that block prayer alerts.',
        },
    },
    {
        status: 'planned',
        area: 'prayer',
        title: { tr: 'Kuşluk ve İşrak Vakitleri', en: 'Duha and Ishraq Times' },
        detail: {
            tr: 'İki vakit de Ezan Vakitleri\'nde görünecek, isteyene hatırlatılacak.',
            en: 'Both will show among the prayer times, with a reminder if you want one.',
        },
    },
    {
        status: 'planned',
        area: 'quran',
        title: { tr: 'Hatimde Günlük Hedef', en: 'A Daily Goal for Your Khatm' },
        detail: {
            tr: 'Üç aylardaki hatim planı yılın her günü açık olacak: bitiş tarihini seçersiniz, günlük sayfanızı söyler.',
            en: 'The khatm plan of the three holy months will work all year: choose the day to finish and it tells you your pages for the day.',
        },
    },
    {
        status: 'planned',
        area: 'dua',
        title: { tr: 'Sabah ve Akşam Duaları', en: 'Morning and Evening Duas' },
        detail: {
            tr: 'Arapçası, meali, kaynağı ve sayacıyla.',
            en: 'With the Arabic, the translation, the source and a counter.',
        },
    },
    {
        status: 'planned',
        area: 'dua',
        title: { tr: 'Hac Rehberi ve Sesli Dualar', en: 'Hajj Guide and Spoken Duas' },
        detail: {
            tr: 'Umre rehberi gibi adım adım hac. Umre duaları da dinlenerek tekrar edilebilecek.',
            en: 'Hajj step by step, like the umrah guide. The umrah duas can also be heard and repeated.',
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
        title: { tr: 'Klasik Tefsirler', en: 'The Classical Tafsirs' },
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
