import { PixelRatio, Platform, StyleProp, StyleSheet, TextStyle } from 'react-native';
import { ArefRuqaa_400Regular, ArefRuqaa_700Bold } from '@expo-google-fonts/aref-ruqaa';
import { MarkaziText_400Regular, MarkaziText_700Bold } from '@expo-google-fonts/markazi-text';
import { ReemKufi_400Regular, ReemKufi_700Bold } from '@expo-google-fonts/reem-kufi';
import { ElMessiri_400Regular, ElMessiri_700Bold } from '@expo-google-fonts/el-messiri';
import { Lora_400Regular, Lora_600SemiBold } from '@expo-google-fonts/lora';
import { wholePixels } from '@/utils/wholePixels';

// Changed copies of the Google fonts, with Diyanet's annotation signs (scripts/build_quran_fonts.py)
const ScheherazadeNew_400Regular = require('@/assets/fonts/ScheherazadeNew_400Regular.ttf');
const ScheherazadeNew_700Bold = require('@/assets/fonts/ScheherazadeNew_700Bold.ttf');
const Amiri_400Regular = require('@/assets/fonts/Amiri_400Regular.ttf');
const Amiri_700Bold = require('@/assets/fonts/Amiri_700Bold.ttf');
const NotoNaskhArabic_400Regular = require('@/assets/fonts/NotoNaskhArabic_400Regular.ttf');
const NotoNaskhArabic_700Bold = require('@/assets/fonts/NotoNaskhArabic_700Bold.ttf');
const Lateef_400Regular = require('@/assets/fonts/Lateef_400Regular.ttf');
const Lateef_700Bold = require('@/assets/fonts/Lateef_700Bold.ttf');
const Harmattan_400Regular = require('@/assets/fonts/Harmattan_400Regular.ttf');
const Harmattan_700Bold = require('@/assets/fonts/Harmattan_700Bold.ttf');
const Mirza_400Regular = require('@/assets/fonts/Mirza_400Regular.ttf');
const Mirza_700Bold = require('@/assets/fonts/Mirza_700Bold.ttf');

export interface ArabicFontOption {
  id: string;
  label: string;
  labelAr: string;
  regularFamily: string;
  boldFamily: string;
  /** false when the font has no Quranic annotation glyphs (waqf/stop marks, sajdah sign, ﴿﴾). */
  hasQuranMarks?: boolean;
  metrics: ArabicFontMetrics;
}

/**
 * Vertical font metrics in em, the larger of the regular and bold files: the line ascent and descent the font
 * declares (hhea), and how far its glyphs actually reach above and below the baseline (marks stacked on letters,
 * tall ligatures). Reach in the fonts with Quran marks: every Quran word shaped with HarfBuzz. `topStacked` is for the
 * few words with two stop signs on top of each other.
 */
export interface ArabicFontMetrics {
  ascent: number;
  descent: number;
  top: number;
  topStacked?: number;
  bottom: number;
}

// Nesih is Scheherazade New and Lahor is Lateef: their licenses reserve the original names for unchanged copies
export const ARABIC_FONT_OPTIONS: ArabicFontOption[] = [
  {
    id: 'scheherazade',
    label: 'Kuran360 Nesih',
    labelAr: 'قرآن ٣٦٠ نسخ',
    regularFamily: 'ScheherazadeNew_400Regular',
    boldFamily: 'ScheherazadeNew_700Bold',
    metrics: { ascent: 1.34, descent: 0.7, top: 1.69, topStacked: 2.12, bottom: 1.49 },
  },
  {
    id: 'amiri',
    label: 'Amiri',
    labelAr: 'أميري',
    regularFamily: 'Amiri_400Regular',
    boldFamily: 'Amiri_700Bold',
    metrics: { ascent: 1.12, descent: 0.63, top: 1.87, topStacked: 2.63, bottom: 1.02 },
  },
  {
    id: 'aref-ruqaa',
    label: 'Aref Ruqaa',
    labelAr: 'عارف رقعة',
    regularFamily: 'ArefRuqaa_400Regular',
    boldFamily: 'ArefRuqaa_700Bold',
    metrics: { ascent: 1.22, descent: 0.24, top: 1.05, bottom: 0.36 },
    hasQuranMarks: false,
  },
  {
    id: 'noto-naskh',
    label: 'Noto Naskh Arabic',
    labelAr: 'نوتو نسخ',
    regularFamily: 'NotoNaskhArabic_400Regular',
    boldFamily: 'NotoNaskhArabic_700Bold',
    metrics: { ascent: 1.07, descent: 0.63, top: 1.41, topStacked: 1.84, bottom: 0.8 },
  },
  {
    id: 'lateef',
    label: 'Kuran360 Lahor',
    labelAr: 'قرآن ٣٦٠ لاهور',
    regularFamily: 'Lateef_400Regular',
    boldFamily: 'Lateef_700Bold',
    metrics: { ascent: 0.95, descent: 0.5, top: 1.21, topStacked: 1.29, bottom: 0.97 },
  },
  {
    id: 'markazi',
    label: 'Markazi Text',
    labelAr: 'مركزي',
    regularFamily: 'MarkaziText_400Regular',
    boldFamily: 'MarkaziText_700Bold',
    metrics: { ascent: 0.84, descent: 0.36, top: 0.81, bottom: 0.47 },
    hasQuranMarks: false,
  },
  {
    id: 'reem-kufi',
    label: 'Reem Kufi',
    labelAr: 'ريم كوفي',
    regularFamily: 'ReemKufi_400Regular',
    boldFamily: 'ReemKufi_700Bold',
    metrics: { ascent: 1.1, descent: 0.4, top: 1.24, bottom: 0.4 },
    hasQuranMarks: false,
  },
  {
    id: 'el-messiri',
    label: 'El Messiri',
    labelAr: 'المسيري',
    regularFamily: 'ElMessiri_400Regular',
    boldFamily: 'ElMessiri_700Bold',
    metrics: { ascent: 1.02, descent: 0.54, top: 1.02, bottom: 0.54 },
    hasQuranMarks: false,
  },
  {
    id: 'harmattan',
    label: 'Harmattan',
    labelAr: 'هرمتان',
    regularFamily: 'Harmattan_400Regular',
    boldFamily: 'Harmattan_700Bold',
    metrics: { ascent: 1.06, descent: 0.65, top: 1.31, topStacked: 1.49, bottom: 1 },
  },
  {
    id: 'mirza',
    label: 'Mirza',
    labelAr: 'ميرزا',
    regularFamily: 'Mirza_400Regular',
    boldFamily: 'Mirza_700Bold',
    metrics: { ascent: 0.55, descent: 0.45, top: 1.22, topStacked: 1.32, bottom: 0.84 },
  },
];

/** Bounds of the Arabic text size in the verse list (settings.surahFontSize), also used by the duas */
export const SURAH_FONT_SIZE = { min: 18, max: 44, step: 2 };
export const DEFAULT_SURAH_FONT_SIZE = 24;

/** Bounds of the reading text size (settings.mealReaderFontSize): the translation reader and the Friday sermons */
export const READING_FONT_SIZE = { min: 14, max: 32, step: 2 };

export const DEFAULT_ARABIC_FONT_ID = 'scheherazade';

/** Extra room on top of the measured glyph reach, for rounding and the marks' antialiasing */
const MARK_ROOM_SLACK = 0.06;

const firstNumber = (...values: unknown[]) => {
  const value = values.find(v => typeof v === 'number');
  return typeof value === 'number' ? value : 0;
};

/**
 * Android: lets the marks above and below Arabic letters draw in full when the text has a lineHeight. React Native
 * splits the leading evenly above and below the font's ascent and descent, and a Text view clips its first line's
 * top and its last line's bottom to that line box, so tall marks (shadda with fatha, stacked marks, small letters)
 * are cut at the top and kasra or tanwin at the bottom. This pads the text by how far the font's glyphs reach past
 * the line box and takes the same amount back with negative margins, so the layout stays as it was. Word by word,
 * pass whether the word stacks two stop signs: the room lies over the line above and would take its taps.
 */
export const withArabicMarkRoom = (style: StyleProp<TextStyle>, font: ArabicFontOption, stackedSigns = true): StyleProp<TextStyle> => {
  if (Platform.OS !== 'android') return style;
  const flat = StyleSheet.flatten(style) ?? {};
  const { fontSize = 14, lineHeight } = flat;
  if (!lineHeight) return style;
  const { ascent, descent, bottom } = font.metrics;
  const top = (stackedSigns && font.metrics.topStacked) || font.metrics.top;
  const halfLeading = (lineHeight / fontSize - ascent - descent) / 2;
  const ratio = PixelRatio.get();
  const roomTop = Math.ceil(fontSize * (Math.max(0, top - ascent - halfLeading) + MARK_ROOM_SLACK));
  const roomBottom = Math.ceil(fontSize * (Math.max(0, bottom - descent - halfLeading) + MARK_ROOM_SLACK));
  return [style, {
    paddingTop: wholePixels(firstNumber(flat.paddingTop, flat.paddingVertical, flat.padding) + roomTop, ratio),
    paddingBottom: wholePixels(firstNumber(flat.paddingBottom, flat.paddingVertical, flat.padding) + roomBottom, ratio),
    marginTop: firstNumber(flat.marginTop, flat.marginVertical, flat.margin) - roomTop,
    marginBottom: firstNumber(flat.marginBottom, flat.marginVertical, flat.margin) - roomBottom,
  }];
};
export const DEFAULT_IMAGE_FONT_ID = 'amiri';

// Reading serif for translation ("meal") text, paired against the Arabic fonts above.
export const TRANSLATION_FONT_FAMILY = 'Lora_400Regular';
export const TRANSLATION_FONT_FAMILY_SEMIBOLD = 'Lora_600SemiBold';

// Every font weight bundled by the app, loaded once via expo-font's useFonts() in App.tsx.
export const BUNDLED_FONTS = {
  ScheherazadeNew_400Regular,
  ScheherazadeNew_700Bold,
  Amiri_400Regular,
  Amiri_700Bold,
  ArefRuqaa_400Regular,
  ArefRuqaa_700Bold,
  NotoNaskhArabic_400Regular,
  NotoNaskhArabic_700Bold,
  Lateef_400Regular,
  Lateef_700Bold,
  MarkaziText_400Regular,
  MarkaziText_700Bold,
  ReemKufi_400Regular,
  ReemKufi_700Bold,
  ElMessiri_400Regular,
  ElMessiri_700Bold,
  Harmattan_400Regular,
  Harmattan_700Bold,
  Mirza_400Regular,
  Mirza_700Bold,
  Lora_400Regular,
  Lora_600SemiBold,
};

export function getFontOption(id: string): ArabicFontOption {
  return ARABIC_FONT_OPTIONS.find(f => f.id === id) ?? ARABIC_FONT_OPTIONS[0];
}

// Supplies the Quranic marks for fonts that lack them (web only - native has no font stacks).
const QURAN_MARKS_FALLBACK_FONT_ID = 'amiri';

/**
 * Resolves the bundled font-family for a given Arabic font option and weight.
 * On web, fonts without Quranic marks get a fallback family so stop marks still render.
 */
export function getArabicFontFamily(fontOption: ArabicFontOption, bold: boolean = false): string {
  const family = bold ? fontOption.boldFamily : fontOption.regularFamily;
  if (Platform.OS !== 'web' || fontOption.hasQuranMarks !== false) return family;
  const fallback = getFontOption(QURAN_MARKS_FALLBACK_FONT_ID);
  return `"${family}", "${bold ? fallback.boldFamily : fallback.regularFamily}"`;
}
