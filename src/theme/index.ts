import type { Palette, ThemeName } from '@msarinc/ui';
import { FONT_SIZES as BASE_FONT_SIZES } from '@msarinc/theme-core';
import { Platform } from 'react-native';
import type { TajweedGroup } from '@/utils/tajweed';
// Audio file naming format: SSSAAA.mp3 where SSS = surah number, AAA = verse number
export const AUDIO_FILE_FORMAT = (surahNumber: number, verseNumber: number): string => {
    const surah = surahNumber.toString().padStart(3, '0');
    const verse = verseNumber.toString().padStart(3, '0');
    return `${surah}${verse}.mp3`;
};

// Surah introduction audio format: SSS000.mp3
export const SURAH_INTRO_FORMAT = (surahNumber: number): string => {
    const surah = surahNumber.toString().padStart(3, '0');
    return `${surah}000.mp3`;
};

export interface Theme {
    primary: string;
    secondary: string;
    accent: string;
    background: string;
    surface: string;
    text: string;
    textSecondary: string;
    success: string;
    error: string;
    warning: string;
    /** Text and icons drawn on a primary-colored fill (buttons, badges, audio bar) */
    headerText: string;
    /** App header bar: sits on the page color so the screen's own content carries the color */
    headerBackground: string;
    headerForeground: string;
    cardBackground: string;
    border: string;
    /** Ink-green icons on page/card backgrounds; lighter than primary in dark mode so icons stand out */
    iconPrimary: string;
    /** The one bold block on a screen (main menu "Surahs"): deep green fill with gilded icon */
    featured: string;
    featuredBorder: string;
    featuredText: string;
    featuredMuted: string;
    featuredIcon: string;
    featuredIconBackground: string;
    /** One color per prayer time (imsak to yatsı), night blue through gilding to dusk rose: muted to sit with ink green and gold */
    prayerColors: readonly string[];
    /** Colored tajweed, one color per rule group (utils/tajweed.ts), in the colored mushafs' tradition */
    tajweedColors: Record<TajweedGroup, string>;
}

// Palette: ink green (mushaf binding) + gilding gold, on a paper tone in light and a binding tone in dark
export const LIGHT_COLORS: Theme = {
    primary: '#1E4A38', // ink green
    secondary: '#2F6B52',
    accent: '#966B22', // gilding
    background: '#EEF0EA', // paper
    surface: '#FAFBF7',
    text: '#1B2420',
    textSecondary: '#5D6862',
    success: '#2F7A4F',
    error: '#B3261E',
    warning: '#B7791F',
    headerText: '#FFFFFF',
    headerBackground: '#EEF0EA',
    headerForeground: '#1E4A38',
    cardBackground: '#FAFBF7',
    border: '#DADFD6',
    iconPrimary: '#1E4A38',
    featured: '#1E4A38',
    featuredBorder: '#1E4A38',
    featuredText: '#F4F1E6',
    featuredMuted: '#B9CBBF',
    featuredIcon: '#E3C27E',
    featuredIconBackground: '#2C5E49',
    prayerColors: ['#3E5C76', '#A87A26', '#B8902F', '#A8642A', '#9C4F55', '#4B4F7A'],
    // Gunne green, kalkale blue, meds in reds, silent letters faded; at least 3.9:1 on paper except the silent gray
    tajweedColors: {
        gunne: '#15803D',
        ihfa: '#C2560C',
        iklab: '#8B3FB5',
        idgam: '#0E7490',
        kalkale: '#2747C7',
        med: '#D02E5A',
        uzunMed: '#9F1239',
        silent: '#858F89',
    },
};

export const LIGHTS_OUT_COLORS: Theme = {
    primary: '#3F7A60', // dimmed so it doesn't glare on pure black
    secondary: '#3F7A60',
    accent: '#B8913F', // gilding, dimmed for pure black
    background: '#000000',
    surface: '#0A0A0A',
    text: '#D8D8DC', // softened instead of pure white to reduce eye strain
    textSecondary: '#8E8E93',
    success: '#3E8E45',
    error: '#C4453D',
    warning: '#C08A2E',
    headerText: '#D8D8DC',
    headerBackground: '#000000',
    headerForeground: '#D8D8DC',
    cardBackground: '#000000',
    border: '#3A3A3C', // #1A1A1A was too close to the black background to be seen
    iconPrimary: '#5E9C80',
    featured: '#0F2A20',
    featuredBorder: '#1F3D31',
    featuredText: '#D8D8DC',
    featuredMuted: '#8E8E93',
    featuredIcon: '#B8913F',
    featuredIconBackground: '#183A2D',
    prayerColors: ['#8FAAC4', '#D2A857', '#DDBB66', '#D9925E', '#CF8A90', '#9A9ED0'],
    tajweedColors: {
        gunne: '#4FB46F',
        ihfa: '#D98642',
        iklab: '#AC7DD1',
        idgam: '#38AABD',
        kalkale: '#7B93E6',
        med: '#E87F9E',
        uzunMed: '#DB5252',
        silent: '#6B746F',
    },
};

export const DARK_COLORS: Theme = {
    primary: '#4E8A70', // works both as a fill under white text (4:1) and as text on the dark page (4.4:1)
    secondary: '#5E9C80',
    accent: '#D2A857', // gilding
    background: '#0E1512', // binding green-black
    surface: '#16201B',
    text: '#E6EAE5',
    textSecondary: '#9AA69F',
    success: '#5FAE78',
    error: '#E5675E',
    warning: '#D9A441',
    headerText: '#FFFFFF',
    headerBackground: '#0E1512',
    headerForeground: '#E6EAE5',
    cardBackground: '#1C2822',
    border: '#2A3731',
    iconPrimary: '#7FB096',
    featured: '#173B2D',
    featuredBorder: '#2A5241',
    featuredText: '#E6EAE5',
    featuredMuted: '#9FBCAD',
    featuredIcon: '#D2A857',
    featuredIconBackground: '#21503D',
    prayerColors: ['#8FAAC4', '#D2A857', '#DDBB66', '#D9925E', '#CF8A90', '#9A9ED0'],
    tajweedColors: {
        gunne: '#5BCB7E',
        ihfa: '#F0954A',
        iklab: '#C08AE8',
        idgam: '#3FC1D6',
        kalkale: '#8AA4FF',
        med: '#FF8FB0',
        uzunMed: '#F25B5B',
        silent: '#76817B',
    },
};

export { SPACING, RADIUS } from '@msarinc/theme-core';

export const FONT_SIZES = {
    ...BASE_FONT_SIZES,
    arabic: 24,
    translation: 16,
} as const;

/** Share of the font size kept below an Arabic line for the marks under the letters (kasra, tanwin, small ya) */
const ARABIC_MARK_ROOM = 0.6;

/**
 * Android: room for the marks under Arabic letters in a line with a set lineHeight. When lineHeight is smaller
 * than the font's own height, React Native keeps the font's full ascent and cuts its descent, so the marks
 * under the letters are clipped (Scheherazade New: 1.34em ascent in a 1.5em line leaves 0.16em below the baseline).
 * The padding lets them draw; the matching negative margin keeps the layout as it was.
 */
export const arabicMarkRoom = (fontSize: number) => {
    if (Platform.OS !== 'android') return null;
    const room = Math.ceil(fontSize * ARABIC_MARK_ROOM);
    return { paddingBottom: room, marginBottom: -room };
};

// Tafsir accent: the verse's tafsir button, the main menu entry and the settings section
export const TAFSIR_COLOR = '#0EA5E9';

/** The app's colors in @msarinc/ui's palette shape, so library components (header toggles, menus) match the app. */
const toLibraryPalette = (theme: Theme): Palette => ({
    background: theme.background,
    text: theme.text,
    textMuted: theme.textSecondary,
    primary: theme.primary,
    primaryHover: theme.secondary,
    surface: theme.cardBackground,
    border: theme.border,
    header: theme.headerBackground,
    danger: theme.error,
    white: '#FFFFFF',
});

export const LIBRARY_PALETTES: Record<ThemeName, Palette> = {
    light: toLibraryPalette(LIGHT_COLORS),
    dark: toLibraryPalette(DARK_COLORS),
    'lights-out': toLibraryPalette(LIGHTS_OUT_COLORS),
};
