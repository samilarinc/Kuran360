import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';
import { mapPage } from './page';
import type { LeafletMapProps } from './types';

const DEFAULT_ZOOM = 15;

interface Engine {
    script: string;
    css: string;
}

let engine: Engine | null = null;

/** The map's document; null for the moment its script takes to load (on the web a file of its own) */
export const useMapPage = (props: LeafletMapProps): string | null => {
    const { theme, isDarkMode } = useTheme();
    const { i18n } = useTranslation();
    const [loaded, setLoaded] = useState(engine);
    useEffect(() => {
        if (loaded) return;
        let gone = false;
        import('./engine.json').then(module => {
            engine = module.default;
            if (!gone) setLoaded(engine);
        }).catch(error => console.error('Error loading the map:', error));
        return () => { gone = true; };
    }, [loaded]);

    // Dark themes darken the tiles too unless the screen picks its own wash
    const tint = props.tint ?? (isDarkMode ? 'night' : undefined);
    // Built once: later centers, markers and the user's dot go in through commands
    return useMemo(
        () => loaded && mapPage(loaded, {
            center: props.center,
            zoom: props.zoom ?? DEFAULT_ZOOM,
            picking: !!props.picking,
            dark: isDarkMode,
            tint,
            lang: i18n.language,
            colors: {
                primary: theme.primary,
                accent: theme.accent,
                background: theme.background,
                surface: theme.cardBackground,
                text: theme.text,
                border: theme.border,
            },
        }),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [loaded, props.picking, theme, tint, i18n.language],
    );
};
