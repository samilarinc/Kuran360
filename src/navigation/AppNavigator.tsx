import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { Platform, BackHandler, Linking, StyleSheet, View } from 'react-native';
import { HomeScreen } from '@/screens/HomeScreen';
import { MainScreen } from '@/screens/MainScreen';
import { SurahDetailScreen } from '@/screens/SurahDetailScreen';
import { SettingsScreen } from '@/screens/SettingsScreen';
import { SearchScreen } from '@/screens/SearchScreen';
import { AboutScreen } from '@/screens/AboutScreen';
import { ProfileScreen } from '@/screens/ProfileScreen';
import { ForumScreen } from '@/screens/ForumScreen';
import { ForumThreadScreen } from '@/screens/ForumThreadScreen';
import { RandomVerseScreen } from '@/screens/RandomVerseScreen';
import { AllTranslationsScreen } from '@/screens/AllTranslationsScreen';
import { TafsirScreen } from '@/screens/TafsirScreen';
import { HadithsScreen } from '@/screens/HadithsScreen';
import { HadithScreen } from '@/screens/HadithScreen';
import { WelcomeScreen } from '@/screens/WelcomeScreen';
import { DesktopTray } from '@/components/DesktopTray';
import { desktopBridge } from '@/services/desktopBridge';
import { DesktopSignInScreen } from '@/screens/DesktopSignInScreen';
import { finishWelcome, isWelcomePending } from '@/services/welcome';
import { isViewAsActive } from '@/services/viewAsMode';
import { MealReaderScreen } from '@/screens/MealReaderScreen';
import { SiyerScreen } from '@/screens/SiyerScreen';
import { MosquesScreen } from '@/screens/MosquesScreen';
import { SadirvanScreen } from '@/screens/SadirvanScreen';
import { SadirvanDetailScreen } from '@/screens/SadirvanDetailScreen';
import { MosqueReviewsScreen } from '@/screens/MosqueReviewsScreen';
import { MosqueReviewDetailScreen } from '@/screens/MosqueReviewDetailScreen';
import { DataManagementScreen } from '@/screens/DataManagementScreen';
import { OfflineAudioScreen } from '@/screens/OfflineAudioScreen';
import { DownloadPill } from '@/components/DownloadPill';
import { HatimScreen } from '@/screens/HatimScreen';
import { HatimDetailScreen } from '@/screens/HatimDetailScreen';
import { PrayerTimesScreen } from '@/screens/PrayerTimesScreen';
import { PrayerNotificationSettingsScreen } from '@/screens/PrayerNotificationSettingsScreen';
import { PrayerMethodScreen } from '@/screens/PrayerMethodScreen';
import { SunScreen } from '@/screens/SunScreen';
import { QiblaScreen } from '@/screens/QiblaScreen';
import { HutbeArchiveScreen } from '@/screens/HutbeArchiveScreen';
import { HutbeScreen } from '@/screens/HutbeScreen';
import { UmrahMapScreen } from '@/screens/UmrahMapScreen';
import { UmrahProgressScreen } from '@/screens/UmrahProgressScreen';
import { DuaListScreen } from '@/screens/DuaListScreen';
import { UmrahDuasScreen } from '@/screens/UmrahDuasScreen';
import { UmrahGuideScreen } from '@/screens/UmrahGuideScreen';
import { UmrahMenuScreen } from '@/screens/UmrahMenuScreen';
import { ToolMenuScreen } from '@/screens/ToolMenuScreen';
import { isSubmenuId, SubmenuId } from '@/data/menuTools';
import { UmrahChecklistScreen } from '@/screens/UmrahChecklistScreen';
import { DuaRequestScreen } from '@/screens/DuaRequestScreen';
import { HijriCalendarScreen } from '@/screens/HijriCalendarScreen';
import { QuranPageScreen } from '@/screens/QuranPageScreen';
import { VerseFinderScreen } from '@/screens/VerseFinderScreen';
import { SearchMenuScreen } from '@/screens/SearchMenuScreen';
import { TopicSearchScreen } from '@/screens/TopicSearchScreen';
import { MemorizationScreen } from '@/screens/MemorizationScreen';
import { ZikirmatikScreen } from '@/screens/ZikirmatikScreen';
import { KazaScreen } from '@/screens/KazaScreen';
import { TalksScreen } from '@/screens/TalksScreen';
import { TalkSeriesScreen } from '@/screens/TalkSeriesScreen';
import { ThreeMonthsScreen } from '@/screens/ThreeMonthsScreen';
import type { SpecialDayId } from '@/utils/hijriCalendar';
import { KandilScreen } from '@/screens/KandilScreen';
import { ZakatScreen } from '@/screens/ZakatScreen';
import { EsmaulHusnaScreen } from '@/screens/EsmaulHusnaScreen';
import { DuasScreen } from '@/screens/DuasScreen';
import { QuranDuaScreen } from '@/screens/QuranDuaScreen';
import { QuranDuasScreen } from '@/screens/QuranDuasScreen';
import { RootVersesScreen } from '@/screens/RootVersesScreen';
import { BugReportsScreen } from '@/screens/BugReportsScreen';
import { TestingScreen } from '@/screens/TestingScreen';
import { UsersScreen } from '@/screens/UsersScreen';
import { MyVersesScreen } from '@/screens/MyVersesScreen';
import { MyVersesPassageScreen } from '@/screens/MyVersesPassageScreen';
import { BookmarksScreen } from '@/screens/BookmarksScreen';
import { RoadmapScreen } from '@/screens/RoadmapScreen';
import { ForumProvider } from '@/contexts/ForumContext';
import { ScreenWrapper } from '@/components/ScreenWrapper';
import { FloatingButton } from '@/components/FloatingButton';
import { GuideTour } from '@/components/GuideTour';
import { guideOfScreen } from '@/services/guide';
import { SPACING } from '@/theme';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useAuth } from '@/contexts/AuthContext';
import { useBugReport } from '@/contexts/BugReportContext';
import { Surah } from '@/types';
import { getSurahsList, loadSurah } from '@/data/quranData';
import { DuaGroup, getQuranDua, parseDuaAddress } from '@/data/quranDuas';
import { rootToSlug, slugToRoot } from '@/utils/arabicText';
import { useStableMethods } from '@/hooks/useStableMethods';
import { NavigationProvider } from '@/contexts/NavigationContext';
import { LoadingView } from '@/components/LoadingView';
import { getDocumentTitle } from './documentTitle';
import { isCapturingNavigation, isNavigationTakenOver, listenForWebLinkClicks, takeOverNavigation } from './webLinks';
import { WebLinkMenu } from '@/components/ContextMenu/WebLinkMenu';
import { useTranslation } from 'react-i18next';

// Safe window access for web platform
const styles = StyleSheet.create({
  floatingRow: {
    position: 'absolute',
    left: SPACING.lg,
    right: SPACING.lg,
    bottom: SPACING.lg,
    flexDirection: 'row',
    flexWrap: 'wrap-reverse',
    alignItems: 'center',
    gap: SPACING.sm,
    zIndex: 10,
  },
});

const getWindow = (): any => {
  if (Platform.OS === 'web') {
    // Use globalThis which is available in modern React Native Web
    return typeof globalThis !== 'undefined' && (globalThis as any).window
      ? (globalThis as any).window
      : null;
  }
  return null;
};

// Marks the browser history entries this page load made: entries left by an earlier load (before a reload)
// carry another id, and their navIndex points into a history this load doesn't have. Rotated whenever the
// in-app history is rebuilt from a URL, so entries made against the old history count as foreign too
const newWebSession = () => Math.random().toString(36).slice(2);
let webSession = newWebSession();

type NavigationHistoryItem = {
  screen: 'Main' | 'Home' | 'SurahDetail' | 'Settings' | 'Search' | 'SearchMenu' | 'TopicSearch' | 'About' | 'Profile' | 'Forum' | 'ForumThread' | 'RandomVerse' | 'AllTranslations' | 'Hatim' | 'HatimDetail' | 'PrayerTimes' | 'PrayerNotificationSettings' | 'PrayerMethod' | 'Sun' | 'Qibla' | 'Hutbe' | 'HutbeArchive' | 'UmrahMenu' | 'UmrahProgress' | 'DuaList' | 'UmrahDuas' | 'UmrahGuide' | 'UmrahChecklist' | 'UmrahMap' | 'DuaRequest' | 'HijriCalendar' | 'QuranPage' | 'MealReader' | 'VerseFinder' | 'Memorization' | 'Zikirmatik' | 'Kaza' | 'Talks' | 'TalkSeries' | 'EsmaulHusna' | 'Duas' | 'QuranDuas' | 'QuranDua' | 'RootVerses' | 'BugReports' | 'Users' | 'Testing' | 'Tafsir' | 'DataManagement' | 'OfflineAudio' | 'Bookmarks' | 'MyVerses' | 'MyVersesPassage' | 'Roadmap' | 'ThreeMonths' | 'Kandil' | 'Zakat' | 'Sadirvan' | 'SadirvanDetail' | 'MosqueReviews' | 'MosqueReviewDetail' | 'Siyer' | 'Mosques' | 'Hadiths' | 'Hadith' | 'Welcome' | 'DesktopSignIn' | 'ToolMenu';
  params?: {
    /** VerseFinder: when the Quick Settings tile asked it to listen */
    listenAt?: number;
    /** UmrahMap: lead to the saved hotel at once */
    toHotel?: boolean;
    menu?: SubmenuId;
    surah?: Surah;
    verseIndex?: number;
    reopened?: number;
    threadId?: string;
    hatimId?: string;
    eventId?: string;
    sadirvanId?: string;
    mosqueId?: string;
    mosque?: { name: string; lat: number; lng: number };
    rate?: boolean;
    seriesId?: string;
    kandilId?: string;
    userId?: string;
    verse?: any;
    pageNumber?: number;
    surahNumber?: number; // Tafsir, MyVersesPassage
    verseNumber?: number; // Tafsir, MyVersesPassage (its first verse)
    toVerse?: number; // MyVersesPassage
    topicId?: number; // Hadiths
    hadithNumber?: number; // Hadith
    sermonId?: string; // Hutbe: the newest one without it
    hash?: string; // DesktopSignIn: the address's hash
    root?: string;
    duaId?: string;
    duaGroup?: DuaGroup; // QuranDuas, and the list a QuranDua was opened from
    startDataUpdate?: boolean;
    reciterId?: string;
    showProhibitions?: boolean;
    topic?: 'prohibitions' | 'problems'; // UmrahGuide
    /** The umrah duas' stage to open on */
    stage?: string;
  };
};

export const AppNavigator: React.FC<{ isDataAvailable: boolean }> = ({ isDataAvailable }) => {
  useEffect(listenForWebLinkClicks, []);

  const { t } = useTranslation();
  const [navigationHistory, setNavigationHistory] = useState<NavigationHistoryItem[]>([
    { screen: 'Main' }
  ]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const currentIndexRef = useRef(0);
  const historyRef = useRef(navigationHistory);
  historyRef.current = navigationHistory;
  const [isLoadingRoute, setIsLoadingRoute] = useState(false);
  const [pendingRedirect, setPendingRedirect] = useState<NavigationHistoryItem | null>(null);
  const { user } = useAuth();
  const { audioState } = useGlobalAudio();
  const { settings, updateSettings } = useSettings();
  const { setCurrentScreen } = useBugReport();

  useEffect(() => { currentIndexRef.current = currentIndex; }, [currentIndex]);

  // A new recitation (nothing was playing before) always starts with tracking on, even if it was turned off last time
  const hadAudioRef = useRef(!!audioState.currentVerse);
  useEffect(() => {
    const hasAudio = !!audioState.currentVerse;
    if (hasAudio && !hadAudioRef.current && !settings.audioTrackingEnabled) {
      updateSettings({ audioTrackingEnabled: true });
    }
    hadAudioRef.current = hasAudio;
    // Only the start of playback matters here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioState.currentVerse]);

  // Auto-disable audio tracking when navigating away from SurahDetail
  useEffect(() => {
    const currentRoute = navigationHistory[currentIndex];
    if (settings.audioTrackingEnabled && audioState.currentVerse &&
      currentRoute.screen !== 'SurahDetail') {
      updateSettings({ audioTrackingEnabled: false });
    }
  }, [currentIndex, navigationHistory, settings.audioTrackingEnabled, audioState.currentVerse, updateSettings]);

  const buildUrl = useCallback((route: NavigationHistoryItem): string => {
    switch (route.screen) {
      case 'Main':
        return '/';
      case 'Settings':
        return '/settings';
      case 'Search':
        return '/search';
      case 'SearchMenu':
        return '/search-menu';
      case 'TopicSearch':
        return '/topic-search';
      case 'SurahDetail':
        if (route.params?.surah) {
          const baseUrl = `/surah/${route.params.surah.number}`;
          return route.params.verseIndex !== undefined ? `${baseUrl}/verse/${route.params.verseIndex + 1}` : baseUrl;
        }
        return '/';
      case 'Home':
        return '/surahs';
      case 'About':
        return '/about';
      case 'Profile':
        return '/profile';
      case 'Forum':
        return '/forum';
      case 'ForumThread':
        return route.params?.threadId ? `/forum/${route.params.threadId}` : '/forum';
      case 'RandomVerse':
        return '/random-verse';
      case 'Hatim':
        return '/hatim';
      case 'HatimDetail':
        return route.params?.hatimId ? `/hatim/${route.params.hatimId}` : '/hatim';
      case 'PrayerTimes':
        return '/prayer-times';
      case 'PrayerNotificationSettings':
        return '/prayer-notifications';
      case 'PrayerMethod':
        return '/prayer-method';
      case 'Sun':
        return '/sun';
      case 'Qibla':
        return '/qibla';
      case 'Hutbe':
        // Not /hutbe: the server has a folder by that name, and opening the page by its address gave its 403
        return route.params?.sermonId ? `/cuma-hutbesi/${route.params.sermonId}` : '/cuma-hutbesi';
      case 'HutbeArchive':
        return '/cuma-hutbesi/onceki';
      case 'ToolMenu':
        return `/menu/${route.params?.menu}`;
      case 'UmrahMenu':
        return '/umrah';
      case 'UmrahProgress':
        return '/umrah-progress';
      case 'DuaList':
        return '/dua-list';
      case 'UmrahDuas':
        return '/umrah-duas';
      case 'UmrahGuide':
        return '/umrah-guide';
      case 'UmrahChecklist':
        return '/umrah-checklist';
      case 'UmrahMap':
        return '/umrah-map';
      case 'DuaRequest':
        return route.params?.userId ? `/dua-request/${route.params.userId}` : '/dua-list';
      case 'HijriCalendar':
        return '/hijri-calendar';
      case 'QuranPage':
        return `/page/${route.params?.pageNumber ?? 1}`;
      case 'MealReader':
        return '/meal';
      case 'Siyer':
        return '/siyer';
      case 'Sadirvan':
        return '/sadirvan';
      case 'SadirvanDetail':
        return route.params?.sadirvanId ? `/sadirvan/${route.params.sadirvanId}` : '/sadirvan';
      case 'MosqueReviews':
        return '/camiler';
      case 'MosqueReviewDetail':
        return route.params?.mosqueId ? `/camiler/${route.params.mosqueId}` : '/camiler';
      case 'VerseFinder':
        return '/verse-finder';
      case 'Memorization':
        return '/memorization';
      case 'Zikirmatik':
        return '/zikirmatik';
      case 'Kaza':
        return '/kaza';
      case 'Talks':
        return '/talks';
      case 'TalkSeries':
        return route.params?.seriesId ? `/talks/${encodeURIComponent(route.params.seriesId)}` : '/talks';
      case 'ThreeMonths':
        return '/uc-aylar';
      case 'Kandil':
        return route.params?.kandilId ? `/kandil/${route.params.kandilId}` : '/uc-aylar';
      case 'Zakat':
        return '/zekat';
      case 'EsmaulHusna':
        return '/esmaul-husna';
      case 'Duas':
        return route.params?.duaId ? `/duas/${route.params.duaId}` : '/duas';
      case 'QuranDuas':
        return route.params?.duaGroup ? `/quran-duas/${route.params.duaGroup}` : '/quran-duas';
      case 'QuranDua':
        return `/quran-duas/${route.params?.duaId}`;
      case 'RootVerses':
        return `/root/${rootToSlug(route.params?.root ?? '')}`;
      case 'BugReports':
        return '/bug-reports';
      case 'Users':
        return '/users';
      case 'Testing':
        return '/testing';
      case 'Mosques':
        return '/mosques';
      case 'DataManagement':
        return '/data';
      case 'OfflineAudio':
        return route.params?.reciterId ? `/data/audio/${route.params.reciterId}` : '/data';
      case 'Bookmarks':
        return '/bookmarks';
      case 'MyVerses':
        return '/my-verses';
      case 'MyVersesPassage': {
        const { surahNumber, verseNumber, toVerse } = route.params ?? {};
        return `/my-verses/${surahNumber}/${verseNumber}${toVerse === verseNumber ? '' : `-${toVerse}`}`;
      }
      case 'Roadmap':
        return '/roadmap';
      case 'Welcome':
        return '/tanitim';
      case 'DesktopSignIn':
        // With its hash, so a reload still knows where the app waits
        return `/masaustu-giris${route.params?.hash ?? ''}`;
      case 'Hadiths':
        return route.params?.topicId ? `/hadisler/konu/${route.params.topicId}` : '/hadisler';
      case 'Hadith':
        return `/hadisler/${route.params?.hadithNumber}`;
      case 'Tafsir': {
        const { surahNumber, verseNumber } = route.params ?? {};
        return `/tafsir${surahNumber ? `/${surahNumber}${verseNumber ? `/${verseNumber}` : ''}` : ''}`;
      }
      default:
        return '/';
    }
  }, []);

  const parseUrl = useCallback(async (pathname: string): Promise<NavigationHistoryItem | null> => {
    if (pathname === '/settings') {
      return { screen: 'Settings' };
    }

    if (pathname === '/search') {
      return { screen: 'Search' };
    }

    if (pathname === '/search-menu') {
      return { screen: 'SearchMenu' };
    }

    // The old "Prayers and duas" submenu: its tools are on the main menu now
    if (pathname === '/prayer-menu') {
      return { screen: 'Main' };
    }

    if (pathname === '/topic-search') {
      return { screen: 'TopicSearch' };
    }

    if (pathname === '/surahs') {
      return { screen: 'Home' };
    }

    if (pathname === '/about') {
      return { screen: 'About' };
    }

    if (pathname === '/profile') {
      return { screen: 'Profile' };
    }

    if (pathname === '/forum') {
      return { screen: 'Forum' };
    }

    // A submenu of the main menu: /menu/reading
    const menuId = pathname.match(/^\/menu\/(\w+)$/)?.[1];
    if (menuId && isSubmenuId(menuId)) {
      return { screen: 'ToolMenu', params: { menu: menuId } };
    }

    if (pathname === '/umrah') {
      return { screen: 'UmrahMenu' };
    }

    if (pathname === '/umrah-progress') {
      return { screen: 'UmrahProgress' };
    }

    // The ihram notification's button
    if (pathname === '/umrah-progress/prohibitions') {
      return { screen: 'UmrahProgress', params: { showProhibitions: true } };
    }

    if (pathname === '/dua-list') {
      return { screen: 'DuaList' };
    }

    if (pathname === '/umrah-duas') {
      return { screen: 'UmrahDuas' };
    }

    if (pathname === '/umrah-guide') {
      return { screen: 'UmrahGuide' };
    }

    if (pathname === '/umrah-map') {
      return { screen: 'UmrahMap' };
    }

    if (pathname === '/umrah-checklist') {
      return { screen: 'UmrahChecklist' };
    }

    if (pathname === '/random-verse') {
      return { screen: 'RandomVerse' };
    }

    const threadMatch = pathname.match(/^\/forum\/(.+)$/);
    if (threadMatch) {
      return { screen: 'ForumThread', params: { threadId: threadMatch[1] } };
    }

    if (pathname === '/hatim') {
      return { screen: 'Hatim' };
    }

    const hatimMatch = pathname.match(/^\/hatim\/(.+)$/);
    if (hatimMatch) {
      return { screen: 'HatimDetail', params: { hatimId: hatimMatch[1] } };
    }

    if (pathname === '/prayer-times') {
      return { screen: 'PrayerTimes' };
    }

    if (pathname === '/prayer-notifications') {
      return { screen: 'PrayerNotificationSettings' };
    }

    if (pathname === '/prayer-method') {
      return { screen: 'PrayerMethod' };
    }
    if (pathname === '/sun') {
      return { screen: 'Sun' };
    }

    const duaRequestMatch = pathname.match(/^\/dua-request\/(.+)$/);
    if (duaRequestMatch) {
      return { screen: 'DuaRequest', params: { userId: duaRequestMatch[1] } };
    }


    if (pathname === '/qibla') {
      return { screen: 'Qibla' };
    }

    if (pathname === '/hutbe') {
      return { screen: 'Hutbe' };
    }

    if (pathname === '/cuma-hutbesi/onceki') {
      return { screen: 'HutbeArchive' };
    }

    // Friday sermons: /cuma-hutbesi (the newest), /cuma-hutbesi/2026-12-25
    const sermonMatch = pathname.match(/^\/cuma-hutbesi(?:\/(\d{4}-\d{2}-\d{2}(?:-\d+)?))?$/);
    if (sermonMatch) {
      return { screen: 'Hutbe', params: { sermonId: sermonMatch[1] } };
    }

    if (pathname === '/hijri-calendar') {
      return { screen: 'HijriCalendar' };
    }

    // The Quick Settings tile (modules/quran-speech): starts listening by itself. Not on the web, where a link
    // shouldn't turn the microphone on.
    if (pathname === '/verse-finder/listen' && Platform.OS !== 'web') {
      return { screen: 'VerseFinder', params: { listenAt: Date.now() } };
    }

    if (pathname === '/verse-finder') {
      return { screen: 'VerseFinder' };
    }

    if (pathname === '/memorization') {
      return { screen: 'Memorization' };
    }

    if (pathname === '/data') {
      return { screen: 'DataManagement' };
    }

    const offlineAudioMatch = pathname.match(/^\/data\/audio\/([\w-]+)$/);
    if (offlineAudioMatch) {
      return { screen: 'OfflineAudio', params: { reciterId: offlineAudioMatch[1] } };
    }

    if (pathname === '/bookmarks') {
      return { screen: 'Bookmarks' };
    }

    if (pathname === '/my-verses') {
      return { screen: 'MyVerses' };
    }

    // One passage: /my-verses/2/255, /my-verses/2/285-286
    const passageMatch = pathname.match(/^\/my-verses\/(\d+)\/(\d+)(?:-(\d+))?$/);
    if (passageMatch) {
      const [surahNumber, verseNumber, toVerse = verseNumber] = passageMatch.slice(1).filter(Boolean).map(Number);
      const count = getSurahsList().find(s => s.number === surahNumber)?.verseCount ?? 0;
      return verseNumber >= 1 && toVerse >= verseNumber && toVerse <= count
        ? { screen: 'MyVersesPassage', params: { surahNumber, verseNumber, toVerse } }
        : { screen: 'MyVerses' };
    }

    if (pathname === '/roadmap') {
      return { screen: 'Roadmap' };
    }

    if (pathname === '/talks') {
      return { screen: 'Talks' };
    }

    if (pathname === '/uc-aylar') {
      return { screen: 'ThreeMonths' };
    }

    const kandilMatch = pathname.match(/^\/kandil\/(regaib|miraj|berat|qadr)$/);
    if (kandilMatch) {
      return { screen: 'Kandil', params: { kandilId: kandilMatch[1] } };
    }

    if (pathname === '/zekat') {
      return { screen: 'Zakat' };
    }

    const talkMatch = pathname.match(/^\/talks\/(.+)$/);
    if (talkMatch) {
      return { screen: 'TalkSeries', params: { seriesId: decodeURIComponent(talkMatch[1]) } };
    }

    if (pathname === '/kaza') {
      return { screen: 'Kaza' };
    }

    if (pathname === '/zikirmatik') {
      return { screen: 'Zikirmatik' };
    }

    if (pathname === '/esmaul-husna') {
      return { screen: 'EsmaulHusna' };
    }

    // Duas in the Quran: /quran-duas, /quran-duas/family (a topic or person), /quran-duas/2_126 (a dua)
    const quranDuaMatch = pathname.match(/^\/quran-duas(?:\/([^/]+))?\/?$/);
    if (quranDuaMatch) {
      const params = parseDuaAddress(quranDuaMatch[1]);
      return { screen: params.duaId ? 'QuranDua' : 'QuranDuas', params };
    }

    const duaMatch = pathname.match(/^\/duas(?:\/([^/]+))?$/);
    if (duaMatch) {
      return { screen: 'Duas', params: duaMatch[1] ? { duaId: duaMatch[1] } : undefined };
    }

    if (pathname === '/bug-reports') {
      return { screen: 'BugReports' };
    }

    if (pathname === '/users') {
      return { screen: 'Users' };
    }

    if (pathname === '/testing') {
      return { screen: 'Testing' };
    }

    if (pathname === '/mosques') {
      return { screen: 'Mosques' };
    }

    const rootMatch = pathname.match(/^\/root\/(.+)$/);
    if (rootMatch) {
      const root = slugToRoot(rootMatch[1]);
      return root ? { screen: 'RootVerses', params: { root } } : null;
    }

    if (pathname === '/siyer') {
      return { screen: 'Siyer' };
    }

    if (pathname === '/meal') {
      return { screen: 'MealReader' };
    }

    if (pathname === '/sadirvan') {
      return { screen: 'Sadirvan' };
    }

    const sadirvanMatch = pathname.match(/^\/sadirvan\/(.+)$/);
    if (sadirvanMatch) {
      return { screen: 'SadirvanDetail', params: { sadirvanId: sadirvanMatch[1] } };
    }

    if (pathname === '/camiler') {
      return { screen: 'MosqueReviews' };
    }

    const mosqueMatch = pathname.match(/^\/camiler\/([a-z]+_\d+)$/);
    if (mosqueMatch) {
      return { screen: 'MosqueReviewDetail', params: { mosqueId: mosqueMatch[1] } };
    }

    const pageMatch = pathname.match(/^\/page\/(\d+)$/);
    if (pageMatch) {
      return { screen: 'QuranPage', params: { pageNumber: Number.parseInt(pageMatch[1], 10) } };
    }

    if (pathname === '/tanitim') return { screen: 'Welcome' };
    if (pathname === '/masaustu-giris') return { screen: 'DesktopSignIn' };

    // Hadiths: /hadisler, /hadisler/konu/282 (a topic), /hadisler/5913 (a hadith)
    const hadithMatch = pathname.match(/^\/hadisler(?:\/(konu\/)?(\d+))?$/);
    if (hadithMatch) {
      const id = hadithMatch[2] ? Number.parseInt(hadithMatch[2], 10) : undefined;
      if (id && !hadithMatch[1]) return { screen: 'Hadith', params: { hadithNumber: id } };
      return { screen: 'Hadiths', params: { topicId: id } };
    }

    // Tafsir reading: /tafsir, /tafsir/2 (a surah), /tafsir/2/255 (opened at a verse)
    const tafsirMatch = pathname.match(/^\/tafsir(?:\/(\d+)(?:\/(\d+))?)?$/);
    if (tafsirMatch) {
      const surahNumber = tafsirMatch[1] ? Number.parseInt(tafsirMatch[1], 10) : undefined;
      const verseNumber = tafsirMatch[2] ? Number.parseInt(tafsirMatch[2], 10) : undefined;
      return { screen: 'Tafsir', params: surahNumber && surahNumber <= 114 ? { surahNumber, verseNumber } : {} };
    }

    // Check for verse-specific URLs: /surah/1/verse/3
    const verseMatch = pathname.match(/^\/surah\/(\d+)\/verse\/(\d+)$/);
    if (verseMatch) {
      const surahNumber = Number.parseInt(verseMatch[1], 10);
      const verseNumber = Number.parseInt(verseMatch[2], 10);

      const surah = await loadSurah(surahNumber);

      // By the surah's verse count: a visitor without the verses still gets the screen, which asks to download them
      if (surah && verseNumber >= 1 && verseNumber <= surah.verseCount) {
        return {
          screen: 'SurahDetail',
          params: { surah, verseIndex: verseNumber - 1 } // Convert to 0-based index
        };
      }
    }

    // Check for surah-only URLs: /surah/1
    const surahMatch = pathname.match(/^\/surah\/(\d+)$/);
    if (surahMatch) {
      const surahNumber = Number.parseInt(surahMatch[1], 10);

      const surah = await loadSurah(surahNumber);

      if (surah) {
        return {
          screen: 'SurahDetail',
          params: { surah }
        };
      }
    }

    return pathname === '/' || pathname === '' ? { screen: 'Main' } : null;
  }, []);

  const updateUrl = useCallback((route: NavigationHistoryItem, navIndex: number) => {
    if (Platform.OS === 'web') {
      const url = buildUrl(route);
      const windowObj = getWindow();
      if (windowObj && windowObj.history) {
        try {
          const doc = (globalThis as any).document;
          if (doc) doc.title = 'Kuran360';
        } catch { }
        windowObj.history.pushState({ navIndex, session: webSession }, 'Kuran360', url);
      }
    }
  }, [buildUrl]);

  const navigateToRoute = useCallback((route: NavigationHistoryItem, addToHistory: boolean = true) => {
    // A middle or Ctrl/Cmd click opens the screen in a new tab when it has an address of its own, and a right click
    // only records where it would go (see webLinks)
    if (Platform.OS === 'web') {
      const url = buildUrl(route);
      if (takeOverNavigation(url !== '/' || route.screen === 'Main' ? url : null, addToHistory)) return;
    }
    if (addToHistory) {
      const newIndex = currentIndexRef.current + 1;
      currentIndexRef.current = newIndex;
      setCurrentIndex(newIndex);
      setNavigationHistory(prev => [...prev.slice(0, newIndex), route]);
      updateUrl(route, newIndex);
    } else {
      const idx = currentIndexRef.current;
      setNavigationHistory(prev => {
        const newHistory = [...prev];
        newHistory[idx] = route;
        return newHistory;
      });
    }
  }, [updateUrl, buildUrl]);

  // Handle browser back/forward buttons and initial URL (Web only)
  useEffect(() => {
    if (Platform.OS === 'web') {
      const windowObj = getWindow();
      if (windowObj) {
        // Bumped on every popstate so a slow parseUrl from an earlier press can't override a later one
        let popSeq = 0;
        const handlePopState = (event: any) => {
          const seq = ++popSeq;
          const targetIndex = event?.state?.navIndex;
          if (typeof targetIndex !== 'number' || targetIndex < 0) return;
          if (event.state.session === webSession && targetIndex < historyRef.current.length) {
            currentIndexRef.current = targetIndex;
            setCurrentIndex(targetIndex);
            return;
          }
          // An entry from before a reload: open whatever its URL names, on top of the main menu,
          // and claim the entry for this load so moving back and forth stays in step
          const { pathname } = windowObj.location;
          parseUrl(pathname).then(route => {
            if (seq !== popSeq) return;
            const history: NavigationHistoryItem[] = route && route.screen !== 'Main' ? [{ screen: 'Main' }, route] : [{ screen: 'Main' }];
            const index = history.length - 1;
            // Every other entry still points into the history being replaced here
            webSession = newWebSession();
            windowObj.history.replaceState({ navIndex: index, session: webSession }, 'Kuran360', pathname);
            setNavigationHistory(history);
            currentIndexRef.current = index;
            setCurrentIndex(index);
          }).catch(() => { });
        };

        windowObj.addEventListener('popstate', handlePopState);

        // Parse initial URL on web - only do this once
        const initializeRoute = async () => {
          setIsLoadingRoute(true);
          try {
            // Kept aside: the replaceState below changes location.pathname to '/'
            const { pathname, hash } = windowObj.location;
            const initialRoute = await parseUrl(pathname);
            const isDesktopSignIn = initialRoute?.screen === 'DesktopSignIn';
            if (isDesktopSignIn) initialRoute.params = { hash };
            if (initialRoute && initialRoute.screen !== 'Main') {
              const mainRoute: NavigationHistoryItem = { screen: 'Main' };
              setNavigationHistory([mainRoute, initialRoute]);
              setCurrentIndex(1);
              currentIndexRef.current = 1;
              // Inject Main into browser history, then push the deep-linked route
              windowObj.history.replaceState({ navIndex: 0, session: webSession }, 'Kuran360', '/');
              windowObj.history.pushState({ navIndex: 1, session: webSession }, 'Kuran360', isDesktopSignIn ? pathname + hash : pathname);
            } else {
              windowObj.history.replaceState({ navIndex: 0, session: webSession }, 'Kuran360', pathname);
            }
          } catch (error) {
            console.error('Error parsing initial URL:', error);
          } finally {
            setIsLoadingRoute(false);
          }
        };

        void initializeRoute();

        return () => {
          windowObj.removeEventListener('popstate', handlePopState);
        };
      }
    }
  }, [parseUrl]);

  // Native: links into the app ("kuran360://prayer-times"), e.g. from the home screen widgets; the path is the web route's
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const openLink = async (url: string | null) => {
      if (!url) return;
      const route = await parseUrl('/' + url.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^\/+/, ''));
      if (!route || route.screen === 'Main') return;
      // The tile tapped again on its own page listens there instead of opening a second one
      const again = !!route.params?.listenAt && historyRef.current[currentIndexRef.current]?.screen === route.screen;
      navigateToRoute(route, !again);
    };
    Linking.getInitialURL().then(openLink).catch(() => { });
    const subscription = Linking.addEventListener('url', ({ url }) => { openLink(url).catch(() => { }); });
    return () => subscription.remove();
  }, [parseUrl, navigateToRoute]);

  // Handle pending redirection after login
  useEffect(() => {
    if (user && pendingRedirect) {
      const route = pendingRedirect;
      setPendingRedirect(null);
      navigateToRoute(route, true);
    }
  }, [user, pendingRedirect, navigateToRoute]);

  const navigation = useMemo(() => ({
    navigate: (screen: 'Main' | 'Home' | 'SurahDetail' | 'Settings' | 'Search' | 'SearchMenu' | 'TopicSearch' | 'About' | 'Profile' | 'Forum' | 'ForumThread' | 'RandomVerse' | 'AllTranslations' | 'Hatim' | 'HatimDetail' | 'PrayerTimes' | 'PrayerNotificationSettings' | 'PrayerMethod' | 'Sun' | 'Qibla' | 'Hutbe' | 'HutbeArchive' | 'UmrahMenu' | 'UmrahProgress' | 'DuaList' | 'UmrahDuas' | 'UmrahGuide' | 'UmrahChecklist' | 'UmrahMap' | 'DuaRequest' | 'HijriCalendar' | 'QuranPage' | 'MealReader' | 'VerseFinder' | 'Memorization' | 'Zikirmatik' | 'Kaza' | 'Talks' | 'TalkSeries' | 'EsmaulHusna' | 'Duas' | 'QuranDuas' | 'QuranDua' | 'RootVerses' | 'BugReports' | 'Users' | 'Testing' | 'Tafsir' | 'DataManagement' | 'OfflineAudio' | 'Bookmarks' | 'MyVerses' | 'MyVersesPassage' | 'Roadmap' | 'ThreeMonths' | 'Kandil' | 'Zakat' | 'Sadirvan' | 'SadirvanDetail' | 'MosqueReviews' | 'MosqueReviewDetail' | 'Siyer' | 'Mosques' | 'Hadiths' | 'Hadith' | 'Welcome' | 'DesktopSignIn' | 'ToolMenu', params?: any) => {
      const route: NavigationHistoryItem = { screen, params };

      // Auth protection for Hatim screens (a new tab, or a right click asking for the address, asks in its own tab)
      if (screen === 'Hatim' || screen === 'HatimDetail') {
        if (!user && !isNavigationTakenOver()) {
          setPendingRedirect(route);
          const profileRoute: NavigationHistoryItem = { screen: 'Profile' };
          navigateToRoute(profileRoute, true);
          return;
        }
      }

      navigateToRoute(route, true);
    },
    goBack: () => {
      // A right click on a back button replayed to find its address: going back has none, and must not happen
      if (isCapturingNavigation()) return;
      if (Platform.OS === 'web') {
        if (currentIndex > 0) {
          getWindow()?.history.back(); // triggers popstate → setCurrentIndex
        } else if (historyRef.current[0]?.screen !== 'Main') {
          // Opened straight from a link: there is no page to go back to, so back leads to the main menu
          navigateToRoute({ screen: 'Main' }, true);
        }
        return;
      }
      if (currentIndex > 0) {
        const newIndex = currentIndex - 1;
        currentIndexRef.current = newIndex;
        setCurrentIndex(newIndex);
      } else {
        const mainRoute: NavigationHistoryItem = { screen: 'Main' };
        setNavigationHistory([mainRoute]);
        currentIndexRef.current = 0;
        setCurrentIndex(0);
      }
    }
  }), [user, navigateToRoute, currentIndex]);

  // Handle Android hardware back button
  useEffect(() => {
    if (Platform.OS === 'android') {
      const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
        if (currentIndex > 0) {
          // Navigate back in history
          navigation.goBack();
          return true; // Prevent default behavior (exit app)
        }
        // If at the first screen (Main), allow default behavior (exit app)
        return false;
      });

      return () => backHandler.remove();
    }
  }, [currentIndex, navigation]);

  // Replaces the URL of the current entry, for screens whose position changes in place (no new history entries)
  const replaceRouteUrl = useCallback((route: NavigationHistoryItem) => {
    if (Platform.OS !== 'web') return;
    const windowObj = getWindow();
    if (windowObj && windowObj.history) {
      try {
        const doc = (globalThis as any).document;
        if (doc) doc.title = 'Kuran360';
      } catch { }
      windowObj.history.replaceState({ navIndex: currentIndexRef.current, session: webSession }, 'Kuran360', buildUrl(route));
    }
  }, [buildUrl]);

  // Scrolling a surah updates the URL with the verse
  const updateVerseUrl = useCallback((surah: Surah, verseIndex?: number) => {
    // Remember it in the history entry too, so coming back (from word roots, translations, tafsir…) reopens that verse.
    // Changed in place: re-rendering the surah on every scroll would move it.
    const entry = historyRef.current[currentIndexRef.current];
    if (entry?.screen === 'SurahDetail' && entry.params?.surah?.number === surah.number) {
      entry.params = { ...entry.params, verseIndex };
    }
    replaceRouteUrl({ screen: 'SurahDetail', params: { surah, verseIndex } });
  }, [replaceRouteUrl]);

  // Turning a mushaf page. Kept in the history entry too (like the verse above), so coming back from a word root
  // reopens the page being read rather than the one the screen was opened at.
  const updatePageUrl = useCallback((pageNumber: number) => {
    const entry = historyRef.current[currentIndexRef.current];
    if (entry?.screen === 'QuranPage') entry.params = { ...entry.params, pageNumber };
    replaceRouteUrl({ screen: 'QuranPage', params: { pageNumber } });
  }, [replaceRouteUrl]);

  // Moving to another passage on the tafsir screen; kept in the history entry so coming back from a verse reopens it
  const updateTafsirUrl = useCallback((surahNumber: number, verseNumber: number) => {
    const entry = historyRef.current[currentIndexRef.current];
    if (entry?.screen !== 'Tafsir') return;
    entry.params = { surahNumber, verseNumber };
    const route: NavigationHistoryItem = { screen: 'Tafsir', params: entry.params };
    replaceRouteUrl(route);
    // replaceRouteUrl resets the tab title, and the title effect doesn't run again for the same screen
    if (Platform.OS === 'web' && typeof document !== 'undefined') document.title = getDocumentTitle(route, t);
  }, [replaceRouteUrl, t]);

  // The previous or next dua takes the open one's place, so back still leads to the list
  const showQuranDua = useCallback((duaId: string) => {
    const entry = historyRef.current[currentIndexRef.current];
    const route: NavigationHistoryItem = { screen: 'QuranDua', params: { ...entry?.params, duaId } };
    navigateToRoute(route, false);
    replaceRouteUrl(route);
  }, [navigateToRoute, replaceRouteUrl]);

  const currentRoute = navigationHistory[currentIndex];
  // The first launch's tour stands in for the main menu; a link to any other page still opens that page
  const [welcoming, setWelcoming] = useState(() => isWelcomePending() && !isViewAsActive());
  const showsWelcome = currentRoute.screen === 'Welcome' || (currentRoute.screen === 'Main' && welcoming);
  const guide = guideOfScreen(currentRoute.screen);
  const leaveWelcome = (signIn: boolean) => {
    finishWelcome();
    setWelcoming(false);
    if (signIn) navigation.navigate('Profile');
    else if (currentRoute.screen === 'Welcome') {
      // The main menu takes the setup's place and goes on with its own tour
      const route: NavigationHistoryItem = { screen: 'Main' };
      navigateToRoute(route, false);
      replaceRouteUrl(route);
    }
  };
  useEffect(() => { setCurrentScreen(currentRoute.screen); }, [currentRoute.screen, setCurrentScreen]);

  // Web tab title follows the screen (React Navigation's own title only sees its container, not this history)
  const documentTitle = getDocumentTitle(currentRoute, t);
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') document.title = documentTitle;
  }, [documentTitle]);

  // Navigation helpers for global components like GlobalAudioBar. Stable, so a verse list doesn't redraw with the navigator.
  const navMethods = useStableMethods({
    goToSurah: async (surahNumber: number) => {
      // A new tab or a right click needs the address now: it only takes the surah's number
      if (isNavigationTakenOver()) {
        navigateToRoute({ screen: 'SurahDetail', params: { surah: { number: surahNumber } as Surah } }, true);
        return;
      }
      const surah = await loadSurah(surahNumber);
      if (surah) {
        const route: NavigationHistoryItem = { screen: 'SurahDetail', params: { surah } };
        navigateToRoute(route, true);
      }
    },
    goToSurahVerse: async (surahNumber: number, verseIndex: number, replace = false) => {
      if (isNavigationTakenOver()) {
        navigateToRoute({ screen: 'SurahDetail', params: { surah: { number: surahNumber } as Surah, verseIndex } }, true);
        return;
      }
      const surah = await loadSurah(surahNumber);
      if (surah) {
        // The surah is already open: reopen it at the verse in place instead of stacking a duplicate entry.
        // The counter changes the screen's key (see below), so it remounts and scrolls to the verse.
        const open = historyRef.current[currentIndexRef.current];
        const alreadyOpen = open?.screen === 'SurahDetail' && open.params?.surah?.number === surah.number;
        const route: NavigationHistoryItem = {
          screen: 'SurahDetail',
          params: { surah, verseIndex, ...(alreadyOpen && { reopened: (open.params?.reopened ?? 0) + 1 }) },
        };
        navigateToRoute(route, !replace && !alreadyOpen);
      }
    },
    goToRoot: (root: string) => {
      navigateToRoute({ screen: 'RootVerses', params: { root } }, true);
    },
    goToSettings: () => {
      if (currentRoute.screen !== 'Settings') navigateToRoute({ screen: 'Settings' }, true);
    },
    goToDataManagement: () => {
      if (currentRoute.screen !== 'DataManagement') navigateToRoute({ screen: 'DataManagement' }, true);
    },
    goToOfflineAudio: (reciterId: string) => {
      if (currentRoute.screen !== 'OfflineAudio' || currentRoute.params?.reciterId !== reciterId) {
        navigateToRoute({ screen: 'OfflineAudio', params: { reciterId } }, true);
      }
    },
  });
  const navHelpers = useMemo(() => ({ ...navMethods, currentEntry: currentRoute }), [navMethods, currentRoute]);

  if (isLoadingRoute) {
    return (
      // No screen in it yet: React Navigation would put "undefined" in the tab title
      <NavigationContainer documentTitle={{ enabled: false }}>
        <LoadingView />
      </NavigationContainer>
    );
  }

  return (
    <NavigationContainer
      documentTitle={{
        formatter: () => documentTitle,
      }}
    >
      <NavigationProvider value={navHelpers}>
        <ForumProvider>
          <ScreenWrapper
            overlay={
              <>
                {Platform.OS === 'web' && <WebLinkMenu />}
                {desktopBridge() && <DesktopTray onOpenPrayerTimes={() => { if (currentRoute.screen !== 'PrayerTimes') navigation.navigate('PrayerTimes'); }} />}
                {/* Downloads on the left, the reading / prayer button on the right; one goes above the other where both don't fit */}
                <View style={styles.floatingRow} pointerEvents="box-none">
                  {/* The data management and offline audio pages show the same downloads themselves */}
                  {!['DataManagement', 'OfflineAudio', 'UmrahMap'].includes(currentRoute.screen) && <DownloadPill />}
                  {!showsWelcome && currentRoute.screen !== 'DesktopSignIn' && <FloatingButton screen={currentRoute.screen} />}
                </View>
                {guide && !showsWelcome && <GuideTour key={`${guide}-${currentIndex}`} id={guide} />}
              </>
            }
          >
            {showsWelcome ? (
              <WelcomeScreen firstRun={welcoming} onDone={() => leaveWelcome(false)} onSignIn={() => leaveWelcome(true)} />
            ) : currentRoute.screen === 'DesktopSignIn' ? (
              <DesktopSignInScreen hash={currentRoute.params?.hash} />
            ) : currentRoute.screen === 'Main' ? (
              <MainScreen
                onNavigate={(screen, params) => {
                  navigation.navigate(screen, params);
                }}
              />
            ) : currentRoute.screen === 'Home' ? (
              <HomeScreen
                navigation={navigation}
                isDataAvailable={isDataAvailable}
              />
            ) : currentRoute.screen === 'Settings' ? (
              <SettingsScreen navigation={navigation} />
            ) : currentRoute.screen === 'Search' ? (
              <SearchScreen navigation={navigation} isDataAvailable={isDataAvailable} />
            ) : currentRoute.screen === 'About' ? (
              <AboutScreen navigation={navigation} />
            ) : currentRoute.screen === 'Profile' ? (
              <ProfileScreen navigation={navigation} />
            ) : currentRoute.screen === 'Forum' ? (
              <ForumScreen navigation={navigation} />
            ) : currentRoute.screen === 'ForumThread' && currentRoute.params?.threadId ? (
              <ForumThreadScreen navigation={navigation} route={{ params: { threadId: currentRoute.params.threadId } }} />
            ) : currentRoute.screen === 'RandomVerse' ? (
              <RandomVerseScreen navigation={navigation} isDataAvailable={isDataAvailable} />
            ) : currentRoute.screen === 'AllTranslations' && currentRoute.params?.verse ? (
              <AllTranslationsScreen navigation={navigation} route={{ params: { verse: currentRoute.params.verse } }} />
            ) : currentRoute.screen === 'OfflineAudio' && currentRoute.params?.reciterId ? (
              <OfflineAudioScreen navigation={navigation} reciterId={currentRoute.params.reciterId} />
            ) : currentRoute.screen === 'DataManagement' ? (
              <DataManagementScreen navigation={navigation} startDataUpdate={currentRoute.params?.startDataUpdate} />
            ) : currentRoute.screen === 'Hadiths' ? (
              <HadithsScreen key={`hadiths-${currentRoute.params?.topicId ?? 0}`} navigation={navigation} topicId={currentRoute.params?.topicId} />
            ) : currentRoute.screen === 'Hadith' && currentRoute.params?.hadithNumber ? (
              <HadithScreen navigation={navigation} hadithNumber={currentRoute.params.hadithNumber} />
            ) : currentRoute.screen === 'Tafsir' ? (
              <TafsirScreen
                // A new instance per history entry: a link to another verse opens there even over an open tafsir
                key={`tafsir-${currentIndex}`}
                navigation={navigation}
                surahNumber={currentRoute.params?.surahNumber}
                verseNumber={currentRoute.params?.verseNumber}
                updateTafsirUrl={updateTafsirUrl}
              />
            ) : currentRoute.screen === 'SurahDetail' && currentRoute.params?.surah ? (
              <SurahDetailScreen
                // A new instance per history entry, so a link to another verse (widget, search) scrolls to it even when a surah is already open.
                // The reopened counter: the same surah asked for again (audio bar) opens at its verse without a new entry.
                // The surah number too: following the recitation into the next surah replaces the entry, and must open it from its top.
                key={`surah-${currentIndex}-${currentRoute.params.surah.number}-${currentRoute.params.reopened ?? 0}`}
                navigation={navigation}
                route={{ params: { surah: currentRoute.params.surah, verseIndex: currentRoute.params.verseIndex } }}
                updateVerseUrl={updateVerseUrl}
              />
            ) : currentRoute.screen === 'Hatim' ? (
              <HatimScreen navigation={navigation} />
            ) : currentRoute.screen === 'HatimDetail' && currentRoute.params?.hatimId ? (
              <HatimDetailScreen navigation={navigation} route={{ params: { hatimId: currentRoute.params.hatimId } }} />
            ) : currentRoute.screen === 'PrayerTimes' ? (
              <PrayerTimesScreen navigation={navigation} />
            ) : currentRoute.screen === 'PrayerNotificationSettings' ? (
              <PrayerNotificationSettingsScreen navigation={navigation} />
            ) : currentRoute.screen === 'PrayerMethod' ? (
              <PrayerMethodScreen navigation={navigation} />
            ) : currentRoute.screen === 'Sun' ? (
              <SunScreen navigation={navigation} />
            ) : currentRoute.screen === 'Qibla' ? (
              <QiblaScreen navigation={navigation} />
            ) : currentRoute.screen === 'Hutbe' ? (
              <HutbeScreen key={`hutbe-${currentRoute.params?.sermonId}`} navigation={navigation} sermonId={currentRoute.params?.sermonId} />
            ) : currentRoute.screen === 'HutbeArchive' ? (
              <HutbeArchiveScreen navigation={navigation} />
            ) : currentRoute.screen === 'ToolMenu' && currentRoute.params?.menu ? (
              <ToolMenuScreen navigation={navigation} menu={currentRoute.params.menu} />
            ) : currentRoute.screen === 'UmrahMenu' ? (
              <UmrahMenuScreen navigation={navigation} />
            ) : currentRoute.screen === 'UmrahProgress' ? (
              <UmrahProgressScreen onNavigate={() => navigation.goBack()} navigation={navigation} params={currentRoute.params} />
            ) : currentRoute.screen === 'DuaList' ? (
              <DuaListScreen onNavigate={() => navigation.goBack()} navigation={navigation} />
            ) : currentRoute.screen === 'UmrahDuas' ? (
              <UmrahDuasScreen onNavigate={() => navigation.goBack()} navigation={navigation} params={currentRoute.params} />
            ) : currentRoute.screen === 'UmrahGuide' ? (
              <UmrahGuideScreen navigation={navigation} params={currentRoute.params} />
            ) : currentRoute.screen === 'UmrahChecklist' ? (
              <UmrahChecklistScreen onNavigate={() => navigation.goBack()} navigation={navigation} />
            ) : currentRoute.screen === 'UmrahMap' ? (
              <UmrahMapScreen navigation={navigation} params={currentRoute.params} />
            ) : currentRoute.screen === 'DuaRequest' && currentRoute.params?.userId ? (
              <DuaRequestScreen navigation={navigation} userId={currentRoute.params.userId} />
            ) : currentRoute.screen === 'HijriCalendar' ? (
              <HijriCalendarScreen navigation={navigation} />
            ) : currentRoute.screen === 'SearchMenu' ? (
              <SearchMenuScreen navigation={navigation} />
            ) : currentRoute.screen === 'TopicSearch' ? (
              <TopicSearchScreen navigation={navigation} isDataAvailable={isDataAvailable} />
            ) : currentRoute.screen === 'VerseFinder' ? (
              <VerseFinderScreen navigation={navigation} isDataAvailable={isDataAvailable} listenAt={currentRoute.params?.listenAt} />
            ) : currentRoute.screen === 'Memorization' ? (
              <MemorizationScreen navigation={navigation} isDataAvailable={isDataAvailable} />
            ) : currentRoute.screen === 'Zikirmatik' ? (
              <ZikirmatikScreen navigation={navigation} />
            ) : currentRoute.screen === 'Kaza' ? (
              <KazaScreen navigation={navigation} />
            ) : currentRoute.screen === 'Talks' ? (
              <TalksScreen navigation={navigation} />
            ) : currentRoute.screen === 'ThreeMonths' ? (
              <ThreeMonthsScreen navigation={navigation} />
            ) : currentRoute.screen === 'Kandil' && currentRoute.params?.kandilId ? (
              <KandilScreen key={currentRoute.params.kandilId} navigation={navigation} id={currentRoute.params.kandilId as SpecialDayId} />
            ) : currentRoute.screen === 'Zakat' ? (
              <ZakatScreen navigation={navigation} />
            ) : currentRoute.screen === 'TalkSeries' && currentRoute.params?.seriesId ? (
              <TalkSeriesScreen key={currentRoute.params.seriesId} navigation={navigation} seriesId={currentRoute.params.seriesId} />
            ) : currentRoute.screen === 'EsmaulHusna' ? (
              <EsmaulHusnaScreen navigation={navigation} />
            ) : currentRoute.screen === 'Duas' ? (
              <DuasScreen navigation={navigation} duaId={currentRoute.params?.duaId} />
            ) : currentRoute.screen === 'QuranDuas' ? (
              <QuranDuasScreen
                key={`quran-duas-${currentRoute.params?.duaGroup ?? 'index'}`}
                navigation={navigation}
                group={currentRoute.params?.duaGroup}
              />
            ) : currentRoute.screen === 'QuranDua' && getQuranDua(currentRoute.params?.duaId) ? (
              <QuranDuaScreen
                navigation={navigation}
                dua={getQuranDua(currentRoute.params?.duaId)!}
                group={currentRoute.params?.duaGroup}
                onShowDua={showQuranDua}
                isDataAvailable={isDataAvailable}
              />
            ) : currentRoute.screen === 'RootVerses' && currentRoute.params?.root ? (
              <RootVersesScreen navigation={navigation} root={currentRoute.params.root} isDataAvailable={isDataAvailable} />
            ) : currentRoute.screen === 'BugReports' ? (
              <BugReportsScreen navigation={navigation} />
            ) : currentRoute.screen === 'Users' ? (
              <UsersScreen navigation={navigation} />
            ) : currentRoute.screen === 'Testing' ? (
              <TestingScreen navigation={navigation} />
            ) : currentRoute.screen === 'Mosques' ? (
              <MosquesScreen navigation={navigation} />
            ) : currentRoute.screen === 'Bookmarks' ? (
              <BookmarksScreen navigation={navigation} />
            ) : currentRoute.screen === 'MyVerses' ? (
              <MyVersesScreen navigation={navigation} />
            ) : currentRoute.screen === 'MyVersesPassage' && currentRoute.params?.surahNumber && currentRoute.params.verseNumber && currentRoute.params.toVerse ? (
              <MyVersesPassageScreen
                navigation={navigation}
                range={{ surah: currentRoute.params.surahNumber, from: currentRoute.params.verseNumber, to: currentRoute.params.toVerse }}
                isDataAvailable={isDataAvailable}
              />
            ) : currentRoute.screen === 'Roadmap' ? (
              <RoadmapScreen navigation={navigation} />
            ) : currentRoute.screen === 'Siyer' ? (
              <SiyerScreen key={`siyer-${currentIndex}`} navigation={navigation} route={{ params: { eventId: currentRoute.params?.eventId } }} />
            ) : currentRoute.screen === 'MealReader' ? (
              <MealReaderScreen navigation={navigation} />
            ) : currentRoute.screen === 'Sadirvan' ? (
              <SadirvanScreen navigation={navigation} />
            ) : currentRoute.screen === 'SadirvanDetail' && currentRoute.params?.sadirvanId ? (
              <SadirvanDetailScreen
                key={`sadirvan-${currentRoute.params.sadirvanId}`}
                navigation={navigation}
                route={{ params: { sadirvanId: currentRoute.params.sadirvanId, rate: currentRoute.params.rate } }}
              />
            ) : currentRoute.screen === 'MosqueReviews' ? (
              <MosqueReviewsScreen navigation={navigation} />
            ) : currentRoute.screen === 'MosqueReviewDetail' && currentRoute.params?.mosqueId ? (
              <MosqueReviewDetailScreen
                key={`mosque-${currentRoute.params.mosqueId}`}
                navigation={navigation}
                route={{ params: { mosqueId: currentRoute.params.mosqueId, mosque: currentRoute.params.mosque } }}
              />
            ) : currentRoute.screen === 'QuranPage' ? (
              <QuranPageScreen
                navigation={navigation}
                route={{ params: { pageNumber: currentRoute.params?.pageNumber, hatimId: currentRoute.params?.hatimId } }}
                updatePageUrl={updatePageUrl}
              />
            ) : (
              <MainScreen
                onNavigate={(screen, params) => {
                  navigation.navigate(screen, params);
                }}
              />
            )}
          </ScreenWrapper>
        </ForumProvider>
      </NavigationProvider>
    </NavigationContainer>
  );
};
