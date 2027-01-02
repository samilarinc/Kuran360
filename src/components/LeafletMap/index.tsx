import React, { useRef, useState } from 'react';
import { Linking, View, StyleSheet, UIManager } from 'react-native';
import { WebView } from 'react-native-webview';
import { useTheme } from '@/contexts/ThemeContext';
import { useMapPage } from './useMapPage';
import { useMapSync } from './useMapSync';
import type { MapCommand, LeafletMapProps } from './types';

export type { MapFit, MapMarker, MapPoint, MapRoute, MapTrail, MapUser } from './types';

// OpenStreetMap tiles want a referring site, so the page claims kuran360.com
const ORIGIN = 'https://kuran360.com';
const OSM_CREDIT = 'https://www.openstreetmap.org/';

/** An update reaching an app built without the WebView has no map; screens then fall back to the list */
export const MAP_AVAILABLE = !!UIManager.getViewManagerConfig?.('RNCWebView');

/** OpenStreetMap through Leaflet in a WebView, from a downloaded map where there is one: markers, the user's dot, a center pin to pick a point, and a dashed path */
export const LeafletMap: React.FC<LeafletMapProps> = props => {
    const { theme } = useTheme();
    const html = useMapPage(props);
    const webView = useRef<WebView>(null);
    /** The system ends the page's process when memory runs short, often while the app is in the background */
    const [lives, setLives] = useState(0);
    const revive = () => setLives(count => count + 1);
    const post = (command: MapCommand) =>
        webView.current?.injectJavaScript(`window.__receive&&window.__receive(${JSON.stringify(command)});true;`);
    const answer = (id: number, data: string | ArrayBuffer | null) =>
        webView.current?.injectJavaScript(`window.__bytes&&window.__bytes(${id},${JSON.stringify(data)});true;`);
    const onEvent = useMapSync(props, html, post, answer, lives);

    if (!MAP_AVAILABLE) return null;

    return (
        <View style={[styles.frame, { backgroundColor: theme.background }, props.style]}>
            {html && (
                <WebView
                    key={lives}
                    ref={webView}
                    onRenderProcessGone={revive}
                    onContentProcessDidTerminate={revive}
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
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    frame: { overflow: 'hidden' },
    webView: { flex: 1 },
});
