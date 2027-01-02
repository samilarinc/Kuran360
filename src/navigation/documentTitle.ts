import type { TFunction } from 'i18next';
import { getRangeLabel } from '@/data/myVersesPresets';
import { DuaGroup, duaGroupTitleKey, duaRange, getQuranDua } from '@/data/quranDuas';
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
    PrayerMethod: 'screenTitles.prayerMethod',
    Sun: 'screenTitles.sun',
    Qibla: 'screenTitles.qibla',
    Hutbe: 'screenTitles.hutbe',
    HutbeArchive: 'hutbeScreen.archive',
    UmrahMenu: 'screenTitles.umrahMenu',
    UmrahProgress: 'screenTitles.umrahProgress',
    DuaList: 'screenTitles.duaList',
    UmrahDuas: 'screenTitles.umrahDuas',
    UmrahGuide: 'screenTitles.umrahGuide',
    UmrahChecklist: 'screenTitles.umrahChecklist',
    UmrahMap: 'umrahMap.title',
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
    QuranDua: 'quranDuas.title',
    BugReports: 'screenTitles.bugReports',
    Users: 'screenTitles.users',
    Testing: 'screenTitles.testing',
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

/** The web tab title for a screen: "<screen> | Kuran360", the surah's, root's, kandil night's or Quran dua's name where there is one, just the app name on the main menu. */
export const getDocumentTitle = (
    route: { screen: string; params?: { surah?: { number: number }; root?: string; menu?: string; kandilId?: string; duaId?: string; duaGroup?: DuaGroup } },
    t: TFunction,
): string => {
    let name: string | undefined;
    const dua = route.screen === 'QuranDua' ? getQuranDua(route.params?.duaId) : undefined;
    if (route.screen === 'SurahDetail' && route.params?.surah) name = getSurahNameByNumber(t, route.params.surah.number);
    else if (route.screen === 'RootVerses' && route.params?.root) name = route.params.root;
    else if (route.screen === 'Kandil' && route.params?.kandilId) name = t(`specialDays.names.${route.params.kandilId}`);
    else if (route.screen === 'ToolMenu' && route.params?.menu) name = t(`mainScreen.submenus.${route.params.menu}`);
    else if (dua) name = `${t(`quranDuas.people.${dua.who}`)}, ${getRangeLabel(t, duaRange(dua))}`;
    else if (route.screen === 'QuranDuas' && route.params?.duaGroup) name = t(duaGroupTitleKey(route.params.duaGroup));
    else if (TITLE_KEYS[route.screen]) name = t(TITLE_KEYS[route.screen]);
    return name ? `${name} | ${APP_NAME}` : APP_NAME;
};
