import { Platform } from 'react-native';
import { VerseShareData, ImageSize, ImageGenerationOptions } from '@/types';
import { getDefaultImageSize } from './imageSizes';
import { DEFAULT_IMAGE_FONT_ID, getArabicFontFamily, getFontOption } from '@/constants/fonts';
import { getVerseLabel } from './verseRange';
import { LIGHT_COLORS, DARK_COLORS } from '@/theme';

const DEFAULT_ARABIC_FONT_CSS = getArabicFontFamily(getFontOption(DEFAULT_IMAGE_FONT_ID));

// Web globals for canvas
declare const document: any;
declare const window: any;

// Canvas types for web
interface HTMLCanvasElement {
  width: number;
  height: number;
  style: any;
  getContext(contextId: string): any;
  toBlob(callback: (blob: Blob | null) => void, type?: string, quality?: number): void;
  toDataURL(type?: string, quality?: number): string;
}

interface CanvasRenderingContext2D {
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  font: string;
  textAlign: string;
  direction: string;
  scale(x: number, y: number): void;
  fillRect(x: number, y: number, width: number, height: number): void;
  strokeRect(x: number, y: number, width: number, height: number): void;
  fillText(text: string, x: number, y: number): void;
  measureText(text: string): { width: number };
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): any;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  stroke(): void;
}

type ThemeMode = 'light' | 'dark';

export interface VerseImagePalette {
  background: string;
  text: string;
  translation: string;
  /** The verse label */
  accent: string;
  /** The rule under the label and the inner frame, like the gilded rules in the app */
  gilding: string;
  border: string;
  gradientTop: string;
  gradientMid: string;
  gradientBottom: string;
  footerText: string;
}

/** The share image's colors, taken from the app's themes so the image looks like the app: ink green and gilding on paper, or on the binding green-black. */
export const getShareImagePalette = (mode: ThemeMode): VerseImagePalette => {
  if (mode === 'dark') {
    return {
      background: DARK_COLORS.background,
      text: DARK_COLORS.text,
      translation: DARK_COLORS.textSecondary,
      accent: DARK_COLORS.iconPrimary,
      gilding: DARK_COLORS.accent,
      border: DARK_COLORS.border,
      gradientTop: 'rgba(127,176,150,0.05)',
      gradientMid: 'rgba(255,255,255,0.02)',
      gradientBottom: 'rgba(210,168,87,0.04)',
      footerText: DARK_COLORS.accent,
    };
  }
  return {
    background: LIGHT_COLORS.surface,
    text: LIGHT_COLORS.text,
    translation: LIGHT_COLORS.textSecondary,
    accent: LIGHT_COLORS.primary,
    gilding: LIGHT_COLORS.accent,
    border: LIGHT_COLORS.border,
    gradientTop: 'rgba(30,74,56,0.015)',
    gradientMid: 'rgba(255,255,255,0.3)',
    gradientBottom: 'rgba(150,107,34,0.03)',
    footerText: LIGHT_COLORS.accent,
  };
};

export class VerseImageGenerator {
  // Default values (will be overridden by size parameter)
  private static readonly DEFAULT_IMAGE_WIDTH = 800;
  private static readonly DEFAULT_IMAGE_HEIGHT = 600;
  private static readonly DEFAULT_PADDING = 50;

  /**
   * Ayet resmini oluşturur (sadece web platformunda)
   */
  static async generateVerseImage(verseData: VerseShareData, options?: ImageGenerationOptions): Promise<string | null> {
    console.log('generateVerseImage başlatıldı', verseData);

    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      console.log('Resim oluşturma sadece web platformunda destekleniyor');
      return null;
    }

    try {
      const imageSize = options?.size || getDefaultImageSize();
      console.log('Canvas oluşturuluyor...', imageSize);

      const canvas = this.createCanvas(imageSize);
      const ctx = canvas.getContext('2d');

      if (!ctx) {
        throw new Error('Canvas context oluşturulamadı');
      }

      console.log('Ayet resmi çiziliyor...');
      const palette = getShareImagePalette(options?.themeMode || 'light');
      const arabicFontCss = options?.arabicFontCss ?? DEFAULT_ARABIC_FONT_CSS;
      const fontScale = options?.fontScale ?? 1.0;

      // Ensure the selected font is loaded before drawing on canvas
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        await document.fonts.ready;
      }

      await this.drawVerseImage(ctx, verseData, palette, imageSize, arabicFontCss, fontScale);

      console.log('Canvas blob\'a dönüştürülüyor...');
      // Canvas'ı blob'a dönüştür
      return new Promise((resolve) => {
        canvas.toBlob((blob: Blob | null) => {
          if (blob) {
            const url = URL.createObjectURL(blob);
            console.log('Resim başarıyla oluşturuldu:', url);
            resolve(url);
          } else {
            console.error('Blob oluşturulamadı');
            resolve(null);
          }
        }, 'image/png', 0.9);
      });
    } catch (error) {
      console.error('Ayet resmi oluşturma hatası:', error);
      return null;
    }
  }

  /**
   * Canvas elementi oluşturur
   */
  private static createCanvas(imageSize: ImageSize): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = imageSize.width;
    canvas.height = imageSize.height;

    // Canvas'ı yüksek çözünürlükte render et
    const dpr = window.devicePixelRatio || 1;
    const displayWidth = canvas.width;
    const displayHeight = canvas.height;

    canvas.width = displayWidth * dpr;
    canvas.height = displayHeight * dpr;
    canvas.style.width = displayWidth + 'px';
    canvas.style.height = displayHeight + 'px';

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(dpr, dpr);
    }

    return canvas;
  }

  /**
   * Canvas'a ayet resmini çizer
   */
  private static async drawVerseImage(ctx: CanvasRenderingContext2D, verseData: VerseShareData, palette: VerseImagePalette, imageSize: ImageSize, arabicFontCss: string = DEFAULT_ARABIC_FONT_CSS, fontScale: number = 1.0): Promise<void> {
    const { arabicText, translation } = verseData;

    this.drawBackground(ctx, palette, imageSize);

    const padding = this.calculatePadding(imageSize);
    let fontSizes = this.calculateFontSizes(ctx, arabicText, translation, imageSize, fontScale);
    let layout = this.calculateLayout(ctx, arabicText, translation, fontSizes, imageSize, padding, arabicFontCss);

    // Long texts (e.g. multi-verse ranges): shrink both fonts until the block fits
    while (!layout.fits && fontSizes.arabic > 12) {
      fontSizes = {
        arabic: Math.max(12, Math.floor(fontSizes.arabic * 0.9)),
        translation: Math.max(8, Math.floor(fontSizes.translation * 0.9)),
      };
      layout = this.calculateLayout(ctx, arabicText, translation, fontSizes, imageSize, padding, arabicFontCss);
    }

    this.drawTitle(ctx, getVerseLabel(verseData), layout.titleY, palette, imageSize, fontScale);

    await this.drawArabicText(ctx, arabicText, fontSizes.arabic, layout.arabicY, layout.arabicLines, layout.arabicLineHeight, palette, imageSize, padding, arabicFontCss);

    this.drawTranslation(ctx, translation, fontSizes.translation, layout.translationY, layout.translationLines, layout.translationLineHeight, palette, imageSize, padding);

    this.drawFooter(ctx, palette, imageSize, fontScale);

    // Dekoratif çerçeve
    this.drawBorder(ctx, palette, imageSize);
  }

  /**
   * Resim boyutuna göre padding hesaplar
   */
  private static calculatePadding(imageSize: ImageSize): number {
    // Resim boyutuna göre dinamik padding
    const baseArea = 800 * 600; // Default area
    const currentArea = imageSize.width * imageSize.height;
    const ratio = Math.sqrt(currentArea / baseArea);
    return Math.max(20, Math.min(100, this.DEFAULT_PADDING * ratio));
  }

  /**
   * Arka planı çizer
   */
  private static drawBackground(ctx: CanvasRenderingContext2D, palette: VerseImagePalette, imageSize: ImageSize): void {
    // Ana arka plan
    ctx.fillStyle = palette.background;
    ctx.fillRect(0, 0, imageSize.width, imageSize.height);

    // Çok hafif gradient efekti
    const gradient = ctx.createLinearGradient(0, 0, 0, imageSize.height);
    gradient.addColorStop(0, palette.gradientTop);
    gradient.addColorStop(0.5, palette.gradientMid);
    gradient.addColorStop(1, palette.gradientBottom);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, imageSize.width, imageSize.height);
  }

  /**
   * Font boyutlarını dinamik olarak hesaplar - okunabilir ama sığacak boyutlar
   */
  private static calculateFontSizes(_ctx: CanvasRenderingContext2D, arabicText: string, translation: string, imageSize: ImageSize, fontScale: number = 1.0): { arabic: number; translation: number } {
    // Resim boyutuna göre temel font boyutunu hesapla
    const baseArea = 800 * 600; // Default area
    const currentArea = imageSize.width * imageSize.height;
    const sizeRatio = Math.sqrt(currentArea / baseArea);

    // Arapça metin için font boyutu - okunabilir seviyelerde
    let arabicFontSize = Math.round(36 * sizeRatio);

    if (arabicText.length > 250) {
      arabicFontSize = Math.round(26 * sizeRatio);
    } else if (arabicText.length > 200) {
      arabicFontSize = Math.round(28 * sizeRatio);
    } else if (arabicText.length > 150) {
      arabicFontSize = Math.round(30 * sizeRatio);
    } else if (arabicText.length > 100) {
      arabicFontSize = Math.round(32 * sizeRatio);
    } else if (arabicText.length > 50) {
      arabicFontSize = Math.round(34 * sizeRatio);
    }

    // Çeviri için font boyutu - okunabilir
    let translationFontSize = Math.round(17 * sizeRatio);

    if (translation.length > 350) {
      translationFontSize = Math.round(14 * sizeRatio);
    } else if (translation.length > 250) {
      translationFontSize = Math.round(15 * sizeRatio);
    } else if (translation.length > 150) {
      translationFontSize = Math.round(16 * sizeRatio);
    }

    // fontScale uygula (A+/A- için)
    arabicFontSize = Math.round(arabicFontSize * fontScale);
    translationFontSize = Math.round(translationFontSize * fontScale);

    // Minimum ve maksimum font boyutları
    arabicFontSize = Math.max(12, Math.min(96, arabicFontSize));
    translationFontSize = Math.max(8, Math.min(48, translationFontSize));

    console.log(`Font hesabı: Arapça uzunluk ${arabicText.length} -> ${arabicFontSize}px, Çeviri uzunluk ${translation.length} -> ${translationFontSize}px, boyut oranı: ${sizeRatio}`);

    return {
      arabic: arabicFontSize,
      translation: translationFontSize
    };
  }

  /**
   * Layout pozisyonlarını hesaplar - doğru font ile hesaplama
   */
  private static calculateLayout(ctx: CanvasRenderingContext2D, arabicText: string, translation: string, fontSizes: { arabic: number; translation: number }, imageSize: ImageSize, padding: number, arabicFontCss: string = DEFAULT_ARABIC_FONT_CSS): {
    titleY: number;
    arabicY: number;
    translationY: number;
    arabicLines: string[];
    translationLines: string[];
    arabicLineHeight: number;
    translationLineHeight: number;
    fits: boolean;
  } {
    const footerHeight = Math.round(70 * (imageSize.height / 600)); // footer + alt boşluk
    const minGapBetweenTexts = Math.round(30 * (imageSize.height / 600)); // Arapça-çeviri arası
    const titleYFixed = Math.round(50 * (imageSize.height / 600)); // BAŞLIK ÜSTTE SABİT
    const gapTitleArabic = Math.round(35 * (imageSize.height / 600)); // başlık-ayet arası (biraz daha nefes)

    // Arapça metin için doğru font ayarla ve hesapla
    // Measure with the same font used for drawing so wrapping matches the output
    ctx.font = `${fontSizes.arabic}px ${arabicFontCss}`;
    ctx.textAlign = 'center';
    ctx.direction = 'rtl';

    console.log(`Layout hesaplaması: Arapça font ${fontSizes.arabic}px ayarlandı`);
    const arabicLines = this.wrapText(ctx, arabicText, imageSize.width - (padding * 2), true);
    // Satır aralığını biraz artır: tek satırda +12, birden fazla satırda +14
    const arabicLineHeight = fontSizes.arabic + (arabicLines.length > 1 ? 20 : 12);
    const actualArabicHeight = arabicLines.length * arabicLineHeight;

    // Çeviri için doğru font ayarla ve hesapla  
    ctx.font = `${fontSizes.translation}px "Georgia", serif`;
    ctx.textAlign = 'center';
    ctx.direction = 'ltr';

    console.log(`Layout hesaplaması: Çeviri font ${fontSizes.translation}px ayarlandı`);
    const translationLines = this.wrapText(ctx, `"${translation}"`, imageSize.width - (padding * 2.5));
    const translationLineHeight = fontSizes.translation + 4; // daha sıkı
    const actualTranslationHeight = translationLines.length * translationLineHeight;

    console.log(`DOĞRU Layout: Arapça ${arabicLines.length} satır (${actualArabicHeight}px), Çeviri ${translationLines.length} satır (${actualTranslationHeight}px)`);
    // Başlık sabit; sadece Arapça + çeviri bloğunu arada ortala
    // Tek satır Arapça ise gereksiz boşluğu azalt
    const dynamicGap = arabicLines.length === 1 ? Math.max(12, minGapBetweenTexts - 12) : minGapBetweenTexts;
    const blockHeight = actualArabicHeight + dynamicGap + actualTranslationHeight;
    const spaceAboveBlock = titleYFixed + gapTitleArabic; // blok başlangıcı için minimum
    const availableAfterTitle = imageSize.height - footerHeight - spaceAboveBlock;

    let offset = 0;
    if (blockHeight < availableAfterTitle) {
      offset = (availableAfterTitle - blockHeight) / 2; // sadece aşağı kaydır
    }

    const arabicY = spaceAboveBlock + offset;
    const translationY = arabicY + actualArabicHeight + dynamicGap;

    console.log(`Layout (title fixed): titleY=${titleYFixed}, arabicY=${arabicY}, translationY=${translationY}, offset=${offset}`);

    return {
      titleY: titleYFixed,
      arabicY,
      translationY,
      arabicLines,
      translationLines,
      arabicLineHeight,
      translationLineHeight,
      fits: blockHeight <= availableAfterTitle,
    };
  }

  /**
   * Başlık kısmını çizer
   */
  private static drawTitle(ctx: CanvasRenderingContext2D, titleText: string, y: number, palette: VerseImagePalette, imageSize: ImageSize, fontScale: number = 1.0): void {
    ctx.fillStyle = palette.accent;
    const uiScale = 1 + (fontScale - 1) * 0.4;
    const fontSize = Math.round(22 * Math.sqrt(imageSize.width * imageSize.height / (800 * 600)) * uiScale);
    ctx.font = `bold ${fontSize}px Arial, sans-serif`;
    ctx.textAlign = 'center';

    ctx.fillText(titleText, imageSize.width / 2, y);

    // Başlık altına elegant çizgi
    ctx.strokeStyle = palette.gilding;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    const lineY = y + 15;
    const lineWidth = Math.min(300, imageSize.width * 0.4);
    ctx.moveTo(imageSize.width / 2 - lineWidth / 2, lineY);
    ctx.lineTo(imageSize.width / 2 + lineWidth / 2, lineY);
    ctx.stroke();
  }

  /**
   * Arapça metni çizer
   */
  private static async drawArabicText(ctx: CanvasRenderingContext2D, arabicText: string, fontSize: number, startY: number, precomputedLines?: string[], lineHeightOverride?: number, palette?: VerseImagePalette, imageSize?: ImageSize, padding?: number, arabicFontCss: string = DEFAULT_ARABIC_FONT_CSS): Promise<void> {
    ctx.fillStyle = (palette ?? getShareImagePalette('light')).text;
    ctx.font = `${fontSize}px ${arabicFontCss}`;
    // Blok ortalama: tüm satırlar için en geniş satırı bulup bloğu ortala
    ctx.textAlign = 'right';
    ctx.direction = 'rtl';

    const currentImageSize = imageSize || { width: this.DEFAULT_IMAGE_WIDTH, height: this.DEFAULT_IMAGE_HEIGHT };
    const currentPadding = padding || this.DEFAULT_PADDING;

    const maxWidth = currentImageSize.width - (currentPadding * 2);
    const lines = precomputedLines || this.wrapText(ctx, arabicText, maxWidth, true);
    const lineHeight = lineHeightOverride || (fontSize + 14);

    const widest = lines.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0);
    const startX = (currentImageSize.width + widest) / 2; // sağ kenarı referans alacağız
    console.log(`Arapça çiziliyor (precomputed=${!!precomputedLines}): ${lines.length} satır, başlangıç Y=${startY}, satır yüksekliği=${lineHeight}, en geniş=${widest}, startX=${startX}`);
    lines.forEach((line, index) => {
      const y = startY + (index * lineHeight);
      ctx.fillText(line, startX, y);
    });
    console.log(`Arapça metin bitti. Son satır Y: ${startY + (lines.length - 1) * lineHeight}`);
    return Promise.resolve();
  }

  /**
   * Çeviri metnini çizer
   */
  private static drawTranslation(ctx: CanvasRenderingContext2D, translation: string, fontSize: number, startY: number, precomputedLines?: string[], lineHeightOverride?: number, palette?: VerseImagePalette, imageSize?: ImageSize, padding?: number): void {
    ctx.fillStyle = (palette ?? getShareImagePalette('light')).translation;
    ctx.font = `${fontSize}px "Georgia", serif`;
    ctx.textAlign = 'left';
    ctx.direction = 'ltr';

    const currentImageSize = imageSize || { width: this.DEFAULT_IMAGE_WIDTH, height: this.DEFAULT_IMAGE_HEIGHT };
    const currentPadding = padding || this.DEFAULT_PADDING;

    const maxWidth = currentImageSize.width - (currentPadding * 2.5);
    const quotedTranslation = `"${translation}"`;
    const lines = precomputedLines || this.wrapText(ctx, quotedTranslation, maxWidth);
    const lineHeight = lineHeightOverride || (fontSize + 6);

    const widest = lines.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0);
    const startX = (currentImageSize.width - widest) / 2; // sol kenarı referans alacağız
    console.log(`Çeviri çiziliyor (precomputed=${!!precomputedLines}): ${lines.length} satır, başlangıç Y=${startY}, satır yüksekliği=${lineHeight}, en geniş=${widest}, startX=${startX}`);
    lines.forEach((line, index) => {
      const y = startY + (index * lineHeight);
      ctx.fillText(line, startX, y);
    });
    console.log(`Çeviri bitti. Son satır Y: ${startY + (lines.length - 1) * lineHeight}`);
  }

  /**
   * Alt bilgi kısmını çizer
   */
  private static drawFooter(ctx: CanvasRenderingContext2D, palette: VerseImagePalette, imageSize: ImageSize, fontScale: number = 1.0): void {
    ctx.fillStyle = palette.footerText;
    const uiScale = 1 + (fontScale - 1) * 0.4;
    const fontSize = Math.round(14 * Math.sqrt(imageSize.width * imageSize.height / (800 * 600)) * uiScale);
    ctx.font = `${fontSize}px Arial, sans-serif`;
    ctx.textAlign = 'center';

    const footerText = 'kuran360.com';
    // İç çerçevenin (bottom= imageSize.height - 20) tam üzerine binmemesi için biraz yukarı al
    const footerY = imageSize.height - Math.round(35 * (imageSize.height / 600));
    ctx.fillText(footerText, imageSize.width / 2, footerY);
  }

  /**
   * Çerçeveyi çizer
   */
  private static drawBorder(ctx: CanvasRenderingContext2D, palette: VerseImagePalette, imageSize: ImageSize): void {
    // Dış çerçeve - çok hafif
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(5, 5, imageSize.width - 10, imageSize.height - 10);

    // İç dekoratif çerçeve - daha elegant
    ctx.strokeStyle = palette.gilding;
    ctx.lineWidth = 0.5;
    ctx.strokeRect(20, 20, imageSize.width - 40, imageSize.height - 40);
  }

  /**
   * Metni satırlara böler - Arapça ve Türkçe metinler için düzeltildi
   */
  private static wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, isArabic: boolean = false): string[] {
    if (!text || text.trim().length === 0) return [''];
    console.log(`wrapText başlıyor: "${text.substring(0, 50)}...", maxWidth: ${maxWidth}, isArabic=${isArabic}`);

    // Arapça ve boşluksuz metinler için özel durum: boşluk yoksa karakter bazlı sar
    const hasSpaces = text.includes(' ');
    if (isArabic && !hasSpaces) {
      const lines: string[] = [];
      let currentLine = '';
      for (const char of text) {
        const testLine = currentLine + char;
        const testWidth = ctx.measureText(testLine).width;
        if (testWidth > maxWidth && currentLine !== '') {
          lines.push(currentLine);
          currentLine = char; // yeni satır başlat
        } else {
          currentLine = testLine;
        }
      }
      if (currentLine) lines.push(currentLine);
      console.log(`wrapText (char-mode) sonucu: ${lines.length} satır`);
      return lines;
    }

    // Normal kelime bazlı sarma
    const words = text.split(' ');
    const lines: string[] = [];
    let currentLine = '';
    for (const word of words) {
      const testLine = currentLine === '' ? word : currentLine + ' ' + word;
      const testWidth = ctx.measureText(testLine).width;
      if (testWidth > maxWidth && currentLine !== '') {
        lines.push(currentLine);
        currentLine = word;
        // Eğer tek kelime çok uzunsa karakter bazlı böl
        if (ctx.measureText(word).width > maxWidth) {
          let segment = '';
          for (const ch of word) {
            const segTest = segment + ch;
            if (ctx.measureText(segTest).width > maxWidth && segment !== '') {
              lines.push(segment);
              segment = ch;
            } else {
              segment = segTest;
            }
          }
          currentLine = segment;
        }
      } else {
        currentLine = testLine;
      }
    }
    if (currentLine) lines.push(currentLine);
    if (lines.length === 0) lines.push('');
    console.log(`wrapText sonucu: ${lines.length} satır`);
    return lines;
  }

  /**
   * Canvas'tan base64 data URL'i alır
   */
  static canvasToDataURL(canvas: HTMLCanvasElement): string {
    return canvas.toDataURL('image/png', 0.9);
  }

  /**
   * Data URL'den blob oluşturur
   */
  static async dataURLToBlob(dataURL: string): Promise<Blob> {
    const response = await fetch(dataURL);
    return response.blob();
  }

}
