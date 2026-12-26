import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ARABIC_FONT_OPTIONS, ArabicFontOption, DEFAULT_ARABIC_FONT_ID, getFontOption } from '../../../src/constants/fonts';

const STORAGE_KEY = 'tv_reader_font';

/** Arabic text size in the TV reader (the translation follows at TRANSLATION_RATIO of it) */
export const FONT_SIZE = { min: 48, max: 144, step: 8, default: 88 };
export const TRANSLATION_RATIO = 0.55;

interface Saved { fontId: string; size: number }

/** The reader's Arabic font and size, kept on the device */
export function useReaderFont() {
  const [fontId, setFontId] = React.useState(DEFAULT_ARABIC_FONT_ID);
  const [size, setSize] = React.useState(FONT_SIZE.default);

  React.useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then(raw => {
      if (!raw) return;
      try {
        const saved: Saved = JSON.parse(raw);
        if (ARABIC_FONT_OPTIONS.some(f => f.id === saved.fontId)) setFontId(saved.fontId);
        if (saved.size >= FONT_SIZE.min && saved.size <= FONT_SIZE.max) setSize(saved.size);
      } catch { /* a damaged value just keeps the defaults */ }
    }).catch(() => { });
  }, []);

  const save = (next: Saved) => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => { });
  const selectFont = React.useCallback((id: string) => { setFontId(id); void save({ fontId: id, size }); }, [size]);
  const changeSize = React.useCallback((delta: number) => {
    const next = Math.min(FONT_SIZE.max, Math.max(FONT_SIZE.min, size + delta * FONT_SIZE.step));
    setSize(next);
    void save({ fontId, size: next });
  }, [fontId, size]);

  const font: ArabicFontOption = getFontOption(fontId);
  return { font, fonts: ARABIC_FONT_OPTIONS, size, selectFont, changeSize };
}
