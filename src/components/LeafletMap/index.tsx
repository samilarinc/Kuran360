import React, { useMemo, useRef } from 'react';
import { Linking, View, StyleSheet, UIManager } from 'react-native';
import { WebView } from 'react-native-webview';
import { useTheme } from '@/contexts/ThemeContext';
import { mapPage } from './page';
import { useMapSync } from './useMapSync';
import type { MapCommand, LeafletMapProps } from './types';

export type { MapFit, MapMarker, MapPoint, MapTrail } from './types';

// OpenStreetMap tiles want a referring site, so the page claims kuran360.com
const ORIGIN = 'https://kuran360.com';
const OSM_CREDIT = 'https://www.openstreetmap.org/';
const DEFAULT_ZOOM = 15;

/** An update reaching an app built without the WebView has no map; screens then fall back to the list */
export const MAP_AVAILABLE = !!UIManager.getViewManagerConfig?.('RNCWebView');

/** OpenStreetMap through Leaflet in a WebView: markers, the user's dot, a center pin to pick a point, and a dashed path */
export const LeafletMap: React.FC<LeafletMapProps> = props => {
    const { theme, isDarkMode } = useTheme();
    // Dark themes darken the tiles too unless the screen picks its own wash
    const tint = props.tint ?? (isDarkMode ? 'night' : undefined);
    const webView = useRef<WebView>(null);
    const post = (command: MapCommand) =>
        webView.current?.injectJavaScript(`window.__receive&&window.__receive(${JSON.stringify(command)});true;`);
    const onEvent = useMapSync(props, post);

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

    if (!MAP_AVAILABLE) return null;

    return (
        <View style={[styles.frame, { backgroundColor: theme.background }, props.style]}>
            <WebView
                ref={webView}
                source={{ html, baseUrl: ORIGIN }}
                originWhitelist={['*']}
                javaScriptEnabled
                // The OpenStreetMap credit is a link: it opens in the browser instead of replacing the map
                onShouldStartLoadWithRequest={request => {
                    if (request.url === ORIGIN || request.url === `${ORIGIN}/` || request.url.startsWith('about:')) return true;
                    if (request.url.startsWith(OSM_CREDIT)) Linking.openURL(request.url).catch(() => { });
                    return false;
                }}
                // The WebView paints white until the page loads
                style={[styles.webView, { backgroundColor: theme.background }]}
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
