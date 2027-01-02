/**
 * Every tool the main menu and its submenus open, in one place: the menus build their tiles from it, and the main
 * menu's shortcuts row can show any of them, submenu tools included.
 */
import { Platform } from 'react-native';
import {
    AudioLines, BookCheck, Droplets, BookText, Coins, BookHeart, Footprints, Bookmark, BookMarked, BookOpen, BookOpenText, Brain, CalendarCheck, CircleDot, Compass,
    HandHeart, History, Landmark, Lightbulb, ListChecks, LucideIcon, MapPin, MapPinned, MonitorPlay, Quote, Moon, MoonStar, Navigation, Navigation2, Scroll, Search,
    Sparkle, Sparkles, Star, Sunrise,
} from 'lucide-react-native';
import { RoseIcon } from '@/components/Rose/Rose';
import { QuranSpeech } from '../../modules/quran-speech';
import type { VerseRange } from '@/services/myVersesMerge';
import { DUAS } from './duas';

/** Speech recognition and topic search: in the browser, or natively where modules/quran-speech is built in (Android, iOS) */
export const HAS_SPEECH = Platform.OS === 'web' || QuranSpeech !== null;

/** Quran tools take the primary icon color, worship tools the accent */
export type ToolTone = 'quran' | 'worship';

export interface MenuTool {
    titleKey: string;
    Icon: LucideIcon;
    tone: ToolTone;
    /** The screen it opens, and with what */
    screen: string;
    params?: Record<string, unknown>;
    /** Needs speech recognition; left out where there is none */
    speech?: boolean;
}

/** Shortcut and tile id of a single dua in the Duas screen */
export const duaToolId = (duaId: string) => `dua-${duaId}`;

const TOOLS = {
    'verse-finder': { titleKey: 'mainScreen.menu.verseFinder', Icon: AudioLines, tone: 'quran', screen: 'VerseFinder', speech: true },
    'random-verse': { titleKey: 'mainScreen.menu.randomVerse', Icon: Sparkles, tone: 'quran', screen: 'RandomVerse' },
    // Without topic search the search button opens the classic search directly
    search: { titleKey: 'mainScreen.menu.search', Icon: Search, tone: 'quran', screen: HAS_SPEECH ? 'SearchMenu' : 'Search' },
    'classic-search': { titleKey: 'searchMenu.classicTitle', Icon: Search, tone: 'quran', screen: 'Search', speech: true },
    'topic-search': { titleKey: 'searchMenu.topicTitle', Icon: Lightbulb, tone: 'quran', screen: 'TopicSearch', speech: true },
    memorization: { titleKey: 'mainScreen.menu.memorization', Icon: Brain, tone: 'quran', screen: 'Memorization', speech: true },
    'quran-page': { titleKey: 'mainScreen.menu.quranPage', Icon: BookOpen, tone: 'quran', screen: 'QuranPage' },
    'meal-reader': { titleKey: 'mainScreen.menu.mealReader', Icon: BookText, tone: 'quran', screen: 'MealReader' },
    tafsir: { titleKey: 'mainScreen.menu.tafsir', Icon: BookOpenText, tone: 'quran', screen: 'Tafsir' },
    hatim: { titleKey: 'mainScreen.menu.hatim', Icon: BookCheck, tone: 'quran', screen: 'Hatim' },
    'my-verses': { titleKey: 'myVerses.title', Icon: BookMarked, tone: 'quran', screen: 'MyVerses' },
    bookmarks: { titleKey: 'mainScreen.menu.bookmarks', Icon: Bookmark, tone: 'quran', screen: 'Bookmarks' },
    'prayer-times': { titleKey: 'mainScreen.menu.prayerTimes', Icon: Landmark, tone: 'worship', screen: 'PrayerTimes' },
    sun: { titleKey: 'screenTitles.sun', Icon: Sunrise, tone: 'worship', screen: 'Sun' },
    qibla: { titleKey: 'mainScreen.menu.qibla', Icon: Navigation2, tone: 'worship', screen: 'Qibla' },
    sadirvan: { titleKey: 'mainScreen.menu.sadirvan', Icon: Droplets, tone: 'worship', screen: 'Sadirvan' },
    'mosque-reviews': { titleKey: 'mainScreen.menu.mosqueReviews', Icon: Star, tone: 'worship', screen: 'MosqueReviews' },
    mosques: { titleKey: 'mosquesScreen.title', Icon: MapPin, tone: 'worship', screen: 'Mosques' },
    duas: { titleKey: 'duas.title', Icon: BookHeart, tone: 'worship', screen: 'Duas' },
    kaza: { titleKey: 'kaza.title', Icon: CalendarCheck, tone: 'worship', screen: 'Kaza' },
    zikirmatik: { titleKey: 'mainScreen.menu.zikirmatik', Icon: CircleDot, tone: 'worship', screen: 'Zikirmatik' },
    'esmaul-husna': { titleKey: 'esmaulHusna.title', Icon: Sparkle, tone: 'worship', screen: 'EsmaulHusna' },
    hutbe: { titleKey: 'mainScreen.menu.hutbe', Icon: Scroll, tone: 'worship', screen: 'Hutbe' },
    umrah: { titleKey: 'mainScreen.menu.umrah', Icon: Compass, tone: 'worship', screen: 'UmrahMenu' },
    'umrah-guide': { titleKey: 'umrahMenuScreen.guideTitle', Icon: Footprints, tone: 'worship', screen: 'UmrahGuide' },
    'umrah-checklist': { titleKey: 'umrahMenuScreen.checklistTitle', Icon: ListChecks, tone: 'worship', screen: 'UmrahChecklist' },
    'umrah-progress': { titleKey: 'umrahMenuScreen.progressTitle', Icon: Navigation, tone: 'worship', screen: 'UmrahProgress' },
    'umrah-duas': { titleKey: 'umrahMenuScreen.duasTitle', Icon: BookHeart, tone: 'worship', screen: 'UmrahDuas' },
    'umrah-map': { titleKey: 'umrahMap.title', Icon: MapPinned, tone: 'worship', screen: 'UmrahMap' },
    'quran-duas': { titleKey: 'quranDuas.title', Icon: BookOpenText, tone: 'worship', screen: 'QuranDuas' },
    'dua-list': { titleKey: 'mainScreen.menu.duaList', Icon: ListChecks, tone: 'worship', screen: 'DuaList' },
    'hijri-calendar': { titleKey: 'mainScreen.menu.hijriCalendar', Icon: Moon, tone: 'worship', screen: 'HijriCalendar' },
    talks: { titleKey: 'talks.title', Icon: MonitorPlay, tone: 'worship', screen: 'Talks' },
    hadiths: { titleKey: 'hadiths.title', Icon: Quote, tone: 'worship', screen: 'Hadiths' },
    siyer: { titleKey: 'siyer.title', Icon: RoseIcon, tone: 'worship', screen: 'Siyer' },
    'three-months': { titleKey: 'threeMonths.title', Icon: MoonStar, tone: 'worship', screen: 'ThreeMonths' },
    zakat: { titleKey: 'zakat.title', Icon: Coins, tone: 'worship', screen: 'Zakat' },
} satisfies Record<string, MenuTool>;

/** The fixed tools, then each dua of the Duas screen (a new dua becomes a tool by itself) */
export const MENU_TOOLS: Record<string, MenuTool> = {
    ...TOOLS,
    ...Object.fromEntries(DUAS.map(dua => [duaToolId(dua.id), {
        titleKey: `duas.items.${dua.id}.title`, Icon: HandHeart, tone: 'worship', screen: 'Duas', params: { duaId: dua.id },
    } satisfies MenuTool])),
};

export type MenuToolId = string;

/** The tools this device can open, in the menus' order */
export const AVAILABLE_TOOLS: MenuToolId[] = Object.keys(MENU_TOOLS).filter(id => HAS_SPEECH || !MENU_TOOLS[id].speech);

interface Submenu {
    titleKey: string;
    Icon: LucideIcon;
    tone: ToolTone;
    tools: MenuToolId[];
}

export type SubmenuId = 'reading' | 'memorizing' | 'dues';

/** The main menu's tiles that open a page of tools, at /menu/<id>. Umrah and Search have pages of their own */
export const SUBMENUS: Record<SubmenuId, Submenu> = {
    reading: { titleKey: 'mainScreen.submenus.reading', Icon: BookOpenText, tone: 'quran', tools: ['meal-reader', 'tafsir', 'random-verse'] },
    memorizing: { titleKey: 'mainScreen.submenus.memorizing', Icon: BookMarked, tone: 'quran', tools: ['my-verses', 'memorization', 'hatim', 'bookmarks'] },
    dues: { titleKey: 'mainScreen.submenus.dues', Icon: CalendarCheck, tone: 'worship', tools: ['kaza', 'zakat'] },
};

export const isSubmenuId = (id: string): id is SubmenuId => Object.hasOwn(SUBMENUS, id);

/** The tools by subject, as the shortcuts sheet lists them; the My Verses passages join their group there */
export const TOOL_GROUPS: { id: string; titleKey: string; tools: MenuToolId[] }[] = [
    {
        id: 'quran',
        titleKey: 'mainScreen.sections.quran',
        tools: [
            'verse-finder', 'random-verse', 'search', 'classic-search', 'topic-search', 'memorization', 'quran-page', 'meal-reader', 'tafsir',
            'hatim', 'bookmarks',
        ],
    },
    { id: 'my-verses', titleKey: 'myVerses.title', tools: ['my-verses'] },
    {
        id: 'worship',
        titleKey: 'mainScreen.sections.worship',
        tools: ['prayer-times', 'sun', 'qibla', 'sadirvan', 'mosque-reviews', 'mosques', 'kaza', 'hijri-calendar', 'three-months', 'zakat'],
    },
    { id: 'umrah', titleKey: 'mainScreen.menu.umrah', tools: ['umrah', 'umrah-guide', 'umrah-checklist', 'umrah-progress', 'umrah-duas', 'umrah-map'] },
    {
        id: 'duaZikir',
        titleKey: 'mainScreen.sections.duaZikir',
        tools: ['zikirmatik', 'esmaul-husna', 'duas', 'quran-duas', 'dua-list', ...DUAS.map(dua => duaToolId(dua.id))],
    },
    { id: 'learn', titleKey: 'mainScreen.sections.learn', tools: ['hadiths', 'siyer', 'talks', 'hutbe'] },
];

/** Shortcut id of a My Verses passage; not in MENU_TOOLS, as any range can be one */
export const passageToolId = ({ surah, from, to }: VerseRange): MenuToolId => `verses-${surah}-${from}-${to}`;

export const parsePassageToolId = (id: string): VerseRange | null => {
    const match = id.match(/^verses-(\d+)-(\d+)-(\d+)$/);
    if (!match) return null;
    const [surah, from, to] = match.slice(1).map(Number);
    return surah >= 1 && surah <= 114 && from >= 1 && to >= from ? { surah, from, to } : null;
};

export const PASSAGE_TOOL = { Icon: BookMarked, tone: 'quran', screen: 'MyVersesPassage' } satisfies Omit<MenuTool, 'titleKey'>;

/** Shortcut that always opens the newest last-read place */
export const RESUME_TOOL_ID: MenuToolId = 'resume';

/** Shortcut id of a single verse, one of the last-read places */
export const verseToolId = (surah: number, verse: number): MenuToolId => `verse-${surah}-${verse}`;

export const parseVerseToolId = (id: string): { surah: number; verse: number } | null => {
    const match = id.match(/^verse-(\d+)-(\d+)$/);
    if (!match) return null;
    const [surah, verse] = match.slice(1).map(Number);
    return surah >= 1 && surah <= 114 && verse >= 1 ? { surah, verse } : null;
};

export const READING_PLACE_TOOL = { Icon: History, tone: 'quran', screen: 'SurahDetail' } satisfies Omit<MenuTool, 'titleKey'>;

export const isAvailableTool = (id: string): boolean =>
    AVAILABLE_TOOLS.includes(id) || id === RESUME_TOOL_ID || parsePassageToolId(id) !== null || parseVerseToolId(id) !== null;
