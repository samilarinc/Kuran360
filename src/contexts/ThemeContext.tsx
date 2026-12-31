import React, { createContext, useContext, useMemo, ReactNode } from 'react';
import { LIGHT_COLORS, DARK_COLORS, LIGHTS_OUT_COLORS, Theme } from '@/theme';
import { createCommonStyles, CommonStyles } from '@/theme/common.styles';
export type { Theme, CommonStyles };
import { useTheme as useMsarincTheme } from '@msarinc/ui';
import { useSettings } from './SettingsContext';

const PALETTES: Record<string, Theme> = {
  light: LIGHT_COLORS,
  dark: DARK_COLORS,
  'lights-out': LIGHTS_OUT_COLORS,
};

interface ThemeContextType {
  theme: Theme;
  /** Shared style kit for the active theme */
  common: CommonStyles;
  isDarkMode: boolean;
  toggleDarkMode: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

interface ThemeProviderProps {
  children: ReactNode;
}

export const ThemeProvider: React.FC<ThemeProviderProps> = ({ children }) => {
  const { updateSettings } = useSettings();
  // The library resolves 'system' to light or dark from the device setting
  const { theme: themeName } = useMsarincTheme();

  const theme: Theme = PALETTES[themeName] ?? LIGHT_COLORS;
  const isDarkMode = themeName !== 'light';
  const common = useMemo(() => createCommonStyles(theme), [theme]);

  const contextValue = useMemo<ThemeContextType>(() => ({
    theme,
    common,
    isDarkMode,
    toggleDarkMode: () => updateSettings({ theme: isDarkMode ? 'light' : 'dark' }),
  }), [theme, common, isDarkMode, updateSettings]);

  return (
    <ThemeContext.Provider value={contextValue}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = (): ThemeContextType => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};

// Per theme (its `common` kit), the styles each factory made. Shared by every instance of a component: a list of
// hundreds of rows builds its styles once, not once per row.
const styleCache = new WeakMap<CommonStyles, WeakMap<object, unknown>>();

/**
 * Per-theme styles. Pass a module-level factory so its styles are found again:
 * `const styles = useThemedStyles(createStyles);`
 */
export const useThemedStyles = <T,>(factory: (theme: Theme, common: CommonStyles) => T): T => {
  const { theme, common } = useTheme();
  let made = styleCache.get(common);
  if (!made) {
    made = new WeakMap();
    styleCache.set(common, made);
  }
  if (!made.has(factory)) made.set(factory, factory(theme, common));
  return made.get(factory) as T;
};
