import { Dimensions } from 'react-native';

// Every size below is designed for a 1920x1080 screen. Android TV reports 1080p as 960x540 dp (320 dpi) and
// tvOS as 1920x1080 pt, so sizes go through s() to land at the same proportion on both.
const { width, height } = Dimensions.get('window');
const scale = Math.min(width / 1920, height / 1080);
export const s = (size: number): number => Math.round(size * scale);

// 10-foot UI tokens: large type, high contrast, a clear focus ring
export const colors = {
  bg: '#0E1512',
  surface: '#16231D',
  surfaceFocused: '#22362D',
  text: '#F3F5EF',
  textMuted: '#9DB0A5',
  accent: '#D9B96A',
};

export const fontSize = { body: s(30), title: s(56), menu: s(32), arabic: s(96), caption: s(24) };
