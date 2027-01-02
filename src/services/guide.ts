import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import type { View } from 'react-native';
import { isViewAsActive } from '@/services/viewAsMode';

/**
 * The guided tours, opened with the header's info button: a word on the screen, then its main controls one by one.
 * The main menu's and the surah's also start by themselves, once, the first time the screen opens. The screens only
 * name their controls (`guideTarget`); components/GuideTour finds them on screen and draws over them. Apart from the
 * main menu (`menu`) and the surah (`reading`), a tour goes by its screen's name in the navigator.
 */
export const GUIDES = {
    menu: ['surahs', 'shortcuts', 'verse-finder', 'header-controls'],
    reading: ['verse-play', 'verse-word', 'verse-tafsir', 'verse-more'],
    Home: ['home-search', 'home-order'],
    QuranPage: ['quran-page-bar'],
    MealReader: ['meal-reader-bar'],
    Tafsir: ['tafsir-sources', 'tafsir-listen', 'tafsir-surah-link'],
    AllTranslations: ['all-translations-first'],
    RandomVerse: ['random-verse-card', 'random-verse-new'],
    RootVerses: [],
    Search: ['search-input', 'search-filters', 'search-edge'],
    SearchMenu: [],
    TopicSearch: ['topic-search-input'],
    VerseFinder: ['verse-finder-mic', 'verse-finder-file'],
    Memorization: ['memorization-selection', 'memorization-live', 'memorization-help', 'memorization-mic'],
    MyVerses: ['my-verses-preset', 'my-verses-add'],
    MyVersesPassage: ['my-verses-passage-toolbar', 'my-verses-passage-listen', 'my-verses-passage-footer'],
    Bookmarks: ['bookmarks-sort', 'bookmarks-filter', 'bookmarks-actions'],
    PrayerTimes: ['prayer-times-location', 'prayer-times-actions', 'prayer-times-sun', 'prayer-times-method'],
    PrayerNotificationSettings: ['prayer-notification-settings-location', 'prayer-notification-settings-prayer', 'prayer-notification-settings-fasting', 'prayer-notification-settings-sound'],
    PrayerMethod: ['prayer-method-views', 'prayer-method-asr', 'prayer-method-list'],
    Sun: ['sun-scene', 'sun-events', 'sun-date'],
    Qibla: ['qibla-view', 'qibla-compass'],
    HijriCalendar: ['hijri-calendar-month', 'hijri-calendar-day', 'hijri-calendar-mode'],
    ThreeMonths: ['three-months-path', 'three-months-fasts', 'three-months-plan', 'three-months-kandils'],
    Kandil: ['kandil-verses', 'kandil-card', 'kandil-message'],
    Zakat: ['zakat-mode', 'zakat-people', 'zakat-rate', 'zakat-result'],
    Kaza: ['kaza-row', 'kaza-add-span'],
    Zikirmatik: ['zikirmatik-free', 'zikirmatik-new', 'zikirmatik-tasbih', 'zikirmatik-actions'],
    Hatim: ['hatim-personal', 'hatim-shared', 'hatim-new'],
    HatimDetail: ['hatim-detail-stats', 'hatim-detail-part'],
    UmrahMenu: [],
    UmrahProgress: ['umrah-progress-ihram', 'umrah-progress-laps'],
    UmrahMap: [],
    UmrahGuide: ['umrah-guide-school', 'umrah-guide-step', 'umrah-guide-topic'],
    UmrahDuas: ['umrah-duas-stage', 'umrah-duas-lap'],
    UmrahChecklist: ['umrah-checklist-flights', 'umrah-checklist-trip', 'umrah-checklist-route'],
    Duas: ['duas-play', 'duas-part'],
    QuranDuas: ['quran-duas-search', 'quran-duas-all', 'quran-duas-dua'],
    QuranDua: ['quran-dua-listen', 'quran-dua-open', 'quran-dua-steps'],
    DuaList: ['dua-list-pray', 'dua-list-add', 'dua-list-requests', 'dua-list-link'],
    DuaRequest: ['dua-request-topic'],
    EsmaulHusna: ['esmaul-husna-tabs', 'esmaul-husna-day', 'esmaul-husna-search', 'esmaul-husna-tile', 'esmaul-husna-attribute'],
    Hadiths: ['hadiths-search', 'hadiths-topic', 'hadiths-hadith'],
    Hadith: ['hadith-actions'],
    Hutbe: ['hutbe-actions', 'hutbe-audio'],
    HutbeArchive: ['hutbe-archive-sermon'],
    Talks: ['talks-resume', 'talks-add', 'talks-edit'],
    TalkSeries: ['talk-series-watched', 'talk-series-note', 'talk-series-episode'],
    Siyer: ['siyer-view', 'siyer-today', 'siyer-event', 'siyer-stepper', 'siyer-play'],
    Sadirvan: ['sadirvan-view', 'sadirvan-filters', 'sadirvan-sort', 'sadirvan-add'],
    SadirvanDetail: ['sadirvan-detail-scores', 'sadirvan-detail-actions'],
    MosqueReviews: ['mosque-reviews-view', 'mosque-reviews-row'],
    MosqueReviewDetail: ['mosque-review-detail-map', 'mosque-review-detail-score', 'mosque-review-detail-features'],
    Mosques: ['mosques-filters'],
    Settings: ['settings-theme', 'settings-audio', 'settings-display', 'settings-translations'],
    DataManagement: ['data-management-quran', 'data-management-audio', 'data-management-tafsir', 'data-management-speech'],
    OfflineAudio: ['offline-audio-summary', 'offline-audio-tabs', 'offline-audio-part'],
    Profile: ['profile-sign-in', 'profile-account', 'profile-last-read', 'profile-links'],
    About: [],
    Roadmap: ['roadmap-journey', 'roadmap-filters', 'roadmap-feedback'],
    Forum: ['forum-new', 'forum-thread'],
    ForumThread: ['forum-thread-reply'],
    BugReports: ['bug-reports-tabs', 'bug-reports-new', 'bug-reports-filters', 'bug-reports-report'],
    Users: ['users-search', 'users-requests', 'users-user'],
    Testing: ['testing-list', 'testing-add', 'testing-mcp', 'testing-pages', 'testing-tools'],
    ToolMenu: [],
} as const;

export type GuideId = keyof typeof GUIDES;
export type GuideTargetId = (typeof GUIDES)[GuideId][number];

/** The tours that start by themselves */
const AUTO_GUIDES: readonly GuideId[] = ['menu', 'reading'];

export const guideOfScreen = (screen: string): GuideId | null => {
    if (screen === 'Main') return 'menu';
    if (screen === 'SurahDetail') return 'reading';
    return screen in GUIDES ? screen as GuideId : null;
};

const DONE_KEY = 'guide.v1';

let done: GuideId[] = [];
/** The tour opened with the info button */
let opened: GuideId | null = null;
const targets = new Map<GuideTargetId, View>();

const listeners = new Set<() => void>();
const emit = () => listeners.forEach(listener => listener());
const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};

const save = (next: GuideId[]) => {
    done = next;
    emit();
    AsyncStorage.setItem(DONE_KEY, JSON.stringify(done)).catch(error => console.warn('Could not save the seen tours:', error));
};

export const loadGuides = async (): Promise<void> => {
    try {
        const stored = await AsyncStorage.getItem(DONE_KEY);
        if (stored) done = JSON.parse(stored);
    } catch (error) {
        // Better no tour than one that comes back at every start
        done = Object.keys(GUIDES) as GuideId[];
        console.warn('Could not read the seen tours:', error);
    }
};

export const openGuide = (id: GuideId) => {
    opened = id;
    emit();
};

export const closeGuide = (id: GuideId) => {
    if (opened !== id) return;
    opened = null;
    emit();
};

export const finishGuide = (id: GuideId) => {
    closeGuide(id);
    if (AUTO_GUIDES.includes(id) && !done.includes(id) && !isViewAsActive()) save([...done, id]);
};

/** Shows every tour again */
export const restartGuides = () => save([]);

/** Whether the tour has nothing to start by itself for */
export const useGuideDone = (id: GuideId): boolean =>
    useSyncExternalStore(subscribe, () => !AUTO_GUIDES.includes(id) || done.includes(id), () => true);

export const useGuideOpened = (id: GuideId): boolean => useSyncExternalStore(subscribe, () => opened === id, () => false);

/** Whether the tour's first control is on screen, so the screen has finished loading */
export const useGuideReady = (id: GuideId): boolean =>
    useSyncExternalStore(subscribe, () => GUIDES[id].length > 0 && targets.has(GUIDES[id][0] as GuideTargetId), () => false);

const refs = new Map<GuideTargetId, (view: View | null) => void>();

/** The ref of a control a tour points out; the same function every time, so a re-render doesn't detach it */
export const guideTarget = (id: GuideTargetId) => {
    let ref = refs.get(id);
    if (!ref) {
        ref = view => {
            if (view) targets.set(id, view);
            else targets.delete(id);
            // The first controls only: they start a tour
            if (id === 'surahs' || id === 'verse-play') emit();
        };
        refs.set(id, ref);
    }
    return ref;
};

export const getGuideTarget = (id: GuideTargetId) => targets.get(id);

export interface GuideList {
    /** The list's box on screen */
    box: View;
    scrollBy: (distance: number) => void;
}

/** The vertical lists on screen (components/Scrollable), native only: a browser finds the list by itself */
export const guideLists = new Set<GuideList>();
