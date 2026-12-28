import type { TFunction } from 'i18next';
import { getSurahNameByNumber } from '@/utils/surahName';

const APP_NAME = 'Kuran360';

/** Each screen's name for the web tab title, the same text its header shows */
const TITLE_KEYS: Record<string, string> = {
    Home: 'mainScreen.menu.surahs',
    Settings: 'settingsScreen.title',
    Search: 'searchScreen.title',
    SearchMenu: 'searchMenu.title',
    TopicSearch: 'topicSearch.title',
    About: 'screenTitles.about',
    Profile: 'screenTitles.profile',
    Forum: 'screenTitles.forum',
    ForumThread: 'screenTitles.forumThread',
    RandomVerse: 'screenTitles.randomVerse',
    AllTranslations: 'screenTitles.allTranslations',
    Hatim: 'screenTitles.hatim',
    HatimDetail: 'screenTitles.hatim',
    PrayerTimes: 'screenTitles.prayerTimes',
    PrayerNotificationSettings: 'prayerNotifications.title',
    Qibla: 'screenTitles.qibla',
    Hutbe: 'screenTitles.hutbe',
    UmrahMenu: 'screenTitles.umrahMenu',
    UmrahProgress: 'screenTitles.umrahProgress',
    DuaList: 'screenTitles.duaList',
    UmrahDuas: 'screenTitles.umrahDuas',
    UmrahGuide: 'screenTitles.umrahGuide',
    UmrahChecklist: 'screenTitles.umrahChecklist',
    DuaRequest: 'screenTitles.duaRequest',
    HijriCalendar: 'hijriCalendar.title',
    QuranPage: 'mainScreen.menu.quranPage',
    MealReader: 'mainScreen.menu.mealReader',
    Siyer: 'siyer.title',
    Sadirvan: 'mainScreen.menu.sadirvan',
    SadirvanDetail: 'mainScreen.menu.sadirvan',
    MosqueReviews: 'mosqueReviews.title',
    MosqueReviewDetail: 'mosqueReviews.title',
    VerseFinder: 'verseFinder.title',
    Memorization: 'memorization.title',
    Zikirmatik: 'zikirmatik.title',
    Kaza: 'kaza.title',
    Talks: 'talks.title',
    TalkSeries: 'talks.title',
    ThreeMonths: 'threeMonths.title',
    Kandil: 'threeMonths.title',
    Zakat: 'zakat.title',
    EsmaulHusna: 'esmaulHusna.title',
    Duas: 'duas.title',
    QuranDuas: 'quranDuas.title',
    BugReports: 'screenTitles.bugReports',
    Mosques: 'mosquesScreen.title',
    Tafsir: 'screenTitles.tafsir',
    DataManagement: 'screenTitles.dataManagement',
    OfflineAudio: 'screenTitles.offlineAudio',
    Bookmarks: 'screenTitles.bookmarks',
    MyVerses: 'myVerses.title',
    MyVersesPassage: 'myVerses.title',
    Roadmap: 'screenTitles.roadmap',
    Hadiths: 'hadiths.title',
    Hadith: 'hadiths.one',
    Welcome: 'welcome.tour',
    DesktopSignIn: 'desktopSignIn.title',
};

/** The web tab title for a screen: "<screen> | Kuran360", the surah's, root's or kandil night's name where there is one, just the app name on the main menu. */
export const getDocumentTitle = (
    route: { screen: string; params?: { surah?: { number: number }; root?: string; menu?: string; kandilId?: string } },
    t: TFunction,
): string => {
    let name: string | undefined;
    if (route.screen === 'SurahDetail' && route.params?.surah) name = getSurahNameByNumber(t, route.params.surah.number);
    else if (route.screen === 'RootVerses' && route.params?.root) name = route.params.root;
    else if (route.screen === 'Kandil' && route.params?.kandilId) name = t(`specialDays.names.${route.params.kandilId}`);
    else if (route.screen === 'ToolMenu' && route.params?.menu) name = t(`mainScreen.submenus.${route.params.menu}`);
    else if (TITLE_KEYS[route.screen]) name = t(TITLE_KEYS[route.screen]);
    return name ? `${name} | ${APP_NAME}` : APP_NAME;
};
