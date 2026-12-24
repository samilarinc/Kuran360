import React, { useEffect, useMemo, useRef } from 'react';
import { View, StyleSheet } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { mapPage } from './page';
import { useMapSync } from './useMapSync';
import type { MapCommand, LeafletMapProps } from './types';

export type { MapFit, MapMarker, MapPoint, MapTrail } from './types';

const DEFAULT_ZOOM = 15;

export const MAP_AVAILABLE = true;

const FRAME_STYLE = { border: 0, width: '100%', height: '100%' };

/** OpenStreetMap through Leaflet in an iframe: markers, the user's dot, a center pin to pick a point, and a dashed path */
export const LeafletMap: React.FC<LeafletMapProps> = props => {
    const { theme, isDarkMode } = useTheme();
    // Dark themes darken the tiles too unless the screen picks its own wash
    const tint = props.tint ?? (isDarkMode ? 'night' : undefined);
    const frame = useRef<HTMLIFrameElement>(null);
    const post = (command: MapCommand) => frame.current?.contentWindow?.postMessage({ leafletCommand: JSON.stringify(command) }, '*');
    const onEvent = useMapSync(props, post);
    const onEventRef = useRef(onEvent);
    onEventRef.current = onEvent;

    // Built once: later centers, markers and the user's dot go in through post()
    const html = useMemo(
        () => mapPage(props.center, props.zoom ?? DEFAULT_ZOOM, !!props.picking, {
            primary: theme.primary,
            accent: theme.accent,
            background: theme.background,
            surface: theme.cardBackground,
            text: theme.text,
            border: theme.border,
        }, tint),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [props.picking, theme, tint],
    );

    useEffect(() => {
        const listener = (event: MessageEvent) => {
            if (event.source !== frame.current?.contentWindow || typeof event.data?.leafletMap !== 'string') return;
            try {
                onEventRef.current(JSON.parse(event.data.leafletMap));
            } catch { }
        };
        window.addEventListener('message', listener);
        return () => window.removeEventListener('message', listener);
    }, []);

    return (
        <View style={[styles.frame, { backgroundColor: theme.background }, props.style]}>
            {/* Sandboxed without allow-same-origin: nothing in the map page can reach the site's storage or sign-in */}
            <iframe
                ref={frame}
                srcDoc={html}
                title="map"
                sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
                style={{ ...FRAME_STYLE, background: theme.background }}
            />
        </View>
    );
};

const styles = StyleSheet.create({
    frame: { overflow: 'hidden' },
});
