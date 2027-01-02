import type { ThemePreference } from '@msarinc/theme-core';
import type { LucideIcon } from 'lucide-react-native';
import type { Reciter } from '../constants/reciters';
import type { PrayerMethodId } from '../data/prayerMethods';

// A renderable icon: either a lucide icon component, or a real brand logo
// rendered via @expo/vector-icons' FontAwesome6 brands style (e.g. 'whatsapp', 'x-twitter').
export type IconSpec =
  | { kind: 'lucide'; Icon: LucideIcon }
  | { kind: 'brand'; name: string };

export interface WordTranslation {
  arabic: string;
  translation: string;
  root?: string; // Arabic root letters without spaces (e.g. كتب); absent for particles, pronouns, etc.
}

export interface Verse {
  id: string;
  number: number;
  surahNumber: number;
  arabicText: string;
  translation: string;
  transliteration: string;
  wordTranslations: WordTranslation[];
  audioFileName?: string;
  allTranslations?: Record<string, string>; // All available translations
}

export interface Surah {
  number: number;
  name: string;
  arabicName: string;
  revelationPlace: string;
  verseCount: number;
  verses: Verse[];
}

export interface AudioState {
  isPlaying: boolean;
  currentVerse: Verse | null;
  duration: number;
  position: number;
  isLoading: boolean;
  /** The current verse's audio could not be loaded or stopped with an error (network, server) */
  loadError?: boolean;
  /**
   * Set while a mushaf page is read from one whole-page file (see playPage). currentVerse is then the verse being
   * read when verseKnown, otherwise only the page's first verse.
   */
  page?: { number: number; verseKnown: boolean } | null;
  /** Set while the audio bar shows Android Auto's playback: its position is estimated, so words are not tracked */
  fromCar?: boolean;
}

export interface QuranData {
  surahs: Surah[];
  totalSurahs: number;
  totalVerses: number;
}

/** A place outside Türkiye for the prayer times, whole: the city list it comes from may not be on the device */
export interface WorldPlace {
  name: string;
  region: string | null;
  /** ISO 3166 code of two letters */
  country: string;
  lat: number;
  lng: number;
  /** Metres above the sea; null when unknown */
  height: number | null;
  /** IANA name of its time zone */
  zone: string;
  /** Id of the place in Türkiye it was chosen over: another id next to it was picked later, by an older app version */
  instead: string;
}

export interface AppSettings {
  selectedTranslations: string[];
  /** Tool ids pinned to the main menu's shortcuts row (src/data/menuTools.ts), in order */
  menuShortcuts?: string[];
  /** The shortcuts row is hidden on the main menu */
  hideMenuShortcuts?: boolean;
  /** Hides the main menu's daily Seerah card */
  hideDailySiyer?: boolean;
  /** Hides the main menu's daily hadith card */
  hideDailyHadith?: boolean;
  /** Hides the floating button back to the last-read verse */
  hideResumeButton?: boolean;
  /** Hides the floating reminder of a prayer whose time is running out */
  hidePrayerReminder?: boolean;
  favoriteTranslation: string; // Favori meal
  autoplayEnabled: boolean;
  /** Web: the subtitle window opens by itself when the tab is left while audio plays (Chrome's automatic PiP) */
  autoPipEnabled: boolean;
  showTransliteration: boolean;
  showWordTranslations: boolean;
  inlineWordTranslations: boolean;
  showWordRoots: boolean; // word roots: tinted word chips, root on the hover card, tap to open the root
  tajweedColors: boolean; // colored tajweed in the verse's Arabic text (services/tajweed.ts)
  usePaginatedView: boolean;
  surahListOrder?: 'mushaf' | 'revelation'; // unset = mushaf; only the surah list, reading goes on in mushaf order
  theme: ThemePreference;
  audioTrackingEnabled: boolean;
  wordTrackingEnabled: boolean; // Highlight the word being recited (reciters with word timings only)
  selectedReciter: string;
  playbackRate: number;
  // Audio play behavior
  audioPlayMode: 'nextSurah' | 'loopSurah' | 'stopAtEnd' | 'loopVerse';
  // Page view's play button, for reciters with whole-page files: one continuous file per page, or verse by verse
  pageAudioMode: 'page' | 'verse';
  // Reading continuous page audio: stop when the page ends, stop when the surah ends, go on to the next pages, or
  // repeat the page (the audio bar's mode button while a page plays; audioPlayMode stays for verse by verse)
  pagePlayMode: 'stopAtPage' | 'stopAtSurah' | 'continue' | 'loopPage';
  /** Offline reciter downloads only run on Wi-Fi or Ethernet (native; services/offlineAudio.ts) */
  audioDownloadsWifiOnly: boolean;
  // Verse repeat sheet: last used counts (see utils/repeatSequence)
  repeatPerVerse: number; // plays of each verse in a row
  repeatRangeCycles: number; // rounds of the whole range; 0 = until stopped
  repeatGapMs: number; // silence between plays
  // Font settings
  arabicFont: string;      // font id for Quran reading
  imageArabicFont: string; // font id for image generation
  quranPageFontSize: number; // Arabic text size (px) in the mushaf page view
  surahFontSize: number; // Arabic text size (px) in the surah (verse list) view
  quranPageTranslation: string; // translation shown below verses in the page view; '' = none, see WORD_BY_WORD_TRANSLATION_ID
  // Meal Oku: reading one translation on its own, by mushaf page or by surah
  mealReaderTranslation: string; // '' = the favorite translation
  mealReaderMode: 'page' | 'surah';
  mealReaderLayout: 'verses' | 'flow'; // each verse its own paragraph, or one flowing paragraph
  mealReaderFontSize: number;
  mealReaderPage: number; // where the reader was, per mode
  mealReaderSurah: number;
  // Ezberlerim (My Verses): what its verse cards show under the Arabic, apart from the other screens
  myVersesTransliteration?: boolean; // unset = showTransliteration
  myVersesTranslation?: boolean; // unset = shown
  myVersesRepeat?: boolean; // the repeat panel is open
  verseNumberStyle: 'latin' | 'arabic'; // digit style used for ayet numbers throughout the app
  tafsirSource: string; // TafsirSourceId (services/tafsir.ts) the verse's tafsir button opens
  // Prayer times
  prayerLocation?: {
    id: string;
    cityName: string;
    districtName?: string | null;
    /** A chosen place outside Türkiye; the fields above then keep the last one in it, for app versions that only know those */
    world?: WorldPlace | null;
  };
  /** Kept also where the place can't have it: Diyanet's is used there */
  prayerMethod: PrayerMethodId;
  /** Shadow length at which ikindi begins; null: the method's own */
  asrFactor: 1 | 2 | null;
  useGPSForPrayer?: boolean;
  // Home screen verse widgets (Android): a new verse each prayer time, a new verse on every tap, or one fixed verse
  widgetVerseMode: WidgetVerseMode;
  widgetFixedVerse: { surah: number; verse: number };
  /** The verse widgets show the translation without the Arabic */
  widgetVerseMealOnly: boolean;
  /** The calendar leaf widget's look, an id from the server's catalog (services/widgetCatalog.ts) */
  widgetLeafStyle: string;
  /** The daily card widget's design, from the same catalog; '' for the first */
  widgetCard: string;
  /** The calendar leaf stays until the user tears it off, instead of changing at midnight */
  widgetLeafTearByHand: boolean;
}

export type WidgetVerseMode = 'prayer' | 'tap' | 'fixed';

export interface PrayerTime {
  date_index: number;
  miladi: string;
  hicri: string;
  imsak: string;
  gunes: string;
  ogle: string;
  ikindi: string;
  aksam: string;
  yatsi: string;
}

export interface Bookmark {
  id: string;
  surahNumber: number;
  verseNumber: number;
  surahName: string;
  verseText: string;
  createdAt: number;
  /** The verse's own note (at most NOTE_MAX_LENGTH characters) */
  note?: string;
  /** When the note last changed; merging keeps the newest note */
  updatedAt?: number;
}

export interface LastRead {
  surahNumber: number;
  verseNumber: number;
  surahName: string;
  verseText: string;
  timestamp: number;
  url: string;
}

export interface DuaItem {
  id: string;
  person: string;
  topic: string;
  isChecked: boolean;
  isPersonal: boolean;
  createdAt: number;
}

export interface DuaRequest {
  id: string;
  requesterName: string;
  topic: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: number;
}

export interface QuranPagePosition {
  page: number;
  timestamp: number;
}

export interface UserData {
  bookmarks: Bookmark[];
  lastRead: LastRead[];
  quranPage?: QuranPagePosition;
  duaList?: DuaItem[];
}

export interface UserProfile {
  displayName: string;
  email: string;
  photoURL?: string;
  updatedAt: number;
}

// Social/forum types
export interface VerseMention {
  surahNumber: number;
  verseNumber: number;
}

export interface Thread {
  id: string;
  authorId: string;
  authorName?: string;
  authorPhotoURL?: string;
  title: string;
  body: string;
  mentions: VerseMention[];
  createdAt: number; // ms epoch
  updatedAt: number; // ms epoch
  replyCount: number;
}

export interface Post {
  id: string;
  threadId: string;
  authorId: string;
  authorName?: string;
  authorPhotoURL?: string;
  body: string;
  mentions: VerseMention[];
  createdAt: number; // ms epoch
}

export interface SettingsContextType {
  settings: AppSettings;
  updateSettings: (newSettings: Partial<AppSettings>) => void;
  availableTranslations: string[];
  availableReciters: Reciter[];
}

export interface VerseShareData {
  arabicText: string;
  translation: string;
  surahName: string;
  verseNumber: number;
  /** Last verse when sharing a consecutive range (verseNumber..verseNumberEnd). */
  verseNumberEnd?: number;
  surahNumber: number;
}

export interface ImageSize {
  id: string;
  name: string;
  displayName: string;
  width: number;
  height: number;
  aspectRatio: string;
  description: string;
  icon: IconSpec;
}

export interface ImageGenerationOptions {
  themeMode?: 'light' | 'dark';
  size?: ImageSize;
  arabicFontCss?: string;
  fontScale?: number;
  /** Background drawing (see utils/shareBackdrops); plain when omitted */
  backdrop?: import('@/utils/shareBackdrops').ShareBackdropId;
}

export interface HatimPart {
  partNumber: number; // 1-30
  claimedById: string | null;
  claimedByName: string | null;
  isCompleted: boolean;
  claimedAt?: number;
  completedAt?: number;
  pagesRead?: number;
  totalPages?: number;
}

export interface Hatim {
  id: string;
  title: string;
  creatorId: string;
  creatorName: string;
  createdAt: number;
  parts: HatimPart[];
  isCompleted: boolean;
  description?: string;
  deadline?: number;
  isPrivate?: boolean;
  isLocked?: boolean;
}
