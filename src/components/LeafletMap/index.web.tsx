import React, { useEffect, useRef } from 'react';
import { View, StyleSheet } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { useMapPage } from './useMapPage';
import { useMapSync } from './useMapSync';
import type { MapCommand, LeafletMapProps } from './types';

export type { MapFit, MapMarker, MapPoint, MapRoute, MapTrail, MapUser } from './types';

export const MAP_AVAILABLE = true;

const FRAME_STYLE = { border: 0, width: '100%', height: '100%' };

/** OpenStreetMap through Leaflet in an iframe, from a downloaded map where there is one: markers, the user's dot, a center pin to pick a point, and a dashed path */
export const LeafletMap: React.FC<LeafletMapProps> = props => {
    const { theme } = useTheme();
    const html = useMapPage(props);
    const frame = useRef<HTMLIFrameElement>(null);
    const post = (command: MapCommand) => frame.current?.contentWindow?.postMessage({ leafletCommand: JSON.stringify(command) }, '*');
    const answer = (id: number, data: string | ArrayBuffer | null) =>
        frame.current?.contentWindow?.postMessage({ leafletBytes: { id, data } }, '*', data instanceof ArrayBuffer ? [data] : []);
    const onEvent = useMapSync(props, html, post, answer);
    const onEventRef = useRef(onEvent);
    onEventRef.current = onEvent;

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
                srcDoc={html ?? ''}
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
