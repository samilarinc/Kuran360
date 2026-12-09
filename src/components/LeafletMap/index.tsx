import React, { useMemo, useRef } from 'react';
import { View, StyleSheet, UIManager } from 'react-native';
import { WebView } from 'react-native-webview';
import { useTheme } from '@/contexts/ThemeContext';
import { mapPage } from './page';
import { useMapSync } from './useMapSync';
import type { MapCommand, LeafletMapProps } from './types';

export type { MapFit, MapMarker, MapPoint } from './types';

// OpenStreetMap tiles want a referring site, so the page claims kuran360.com
const ORIGIN = 'https://kuran360.com';
const DEFAULT_ZOOM = 15;

/** An update reaching an app built without the WebView has no map; screens then fall back to the list */
export const MAP_AVAILABLE = !!UIManager.getViewManagerConfig?.('RNCWebView');

/** OpenStreetMap through Leaflet in a WebView: markers, the user's dot, a center pin to pick a point, and a dashed path */
export const LeafletMap: React.FC<LeafletMapProps> = props => {
    const { theme } = useTheme();
    const webView = useRef<WebView>(null);
    const post = (command: MapCommand) =>
        webView.current?.injectJavaScript(`window.__receive&&window.__receive(${JSON.stringify(command)});true;`);
    const onEvent = useMapSync(props, post);

    // Built once: later centers, markers and the user's dot go in through post()
    const html = useMemo(
        () => mapPage(props.center, props.zoom ?? DEFAULT_ZOOM, !!props.picking, { primary: theme.primary, accent: theme.accent }, props.tint),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [props.picking, theme.primary, theme.accent, props.tint],
    );

    if (!MAP_AVAILABLE) return null;

    return (
        <View style={[styles.frame, props.style]}>
            <WebView
                ref={webView}
                source={{ html, baseUrl: ORIGIN }}
                originWhitelist={['*']}
                javaScriptEnabled
                style={styles.webView}
                onMessage={event => {
                    try {
                        onEvent(JSON.parse(event.nativeEvent.data));
                    } catch { }
                }}
            />
        </View>
    );
};

const styles = StyleSheet.create({
    frame: { overflow: 'hidden' },
    webView: { flex: 1 },
});
