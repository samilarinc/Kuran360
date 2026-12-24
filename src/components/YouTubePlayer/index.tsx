import React, { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import { View, Text, StyleSheet, UIManager, Linking } from 'react-native';
import { WebView } from 'react-native-webview';
import { isVideoId } from '@/services/talks';
import type { YouTubePlayerHandle, YouTubePlayerProps } from './types';

export type { YouTubePlayerHandle } from './types';

// YouTube refuses embeds without a referring origin ("error 153"), so the page claims kuran360.com
const ORIGIN = 'https://kuran360.com';

const page = (videoId: string, start: number) => `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}#p{position:absolute;inset:0;width:100%;height:100%}</style>
</head><body><div id="p"></div>
<script src="https://www.youtube.com/iframe_api"></script>
<script>
var player;
function send(m){window.ReactNativeWebView.postMessage(JSON.stringify(m))}
function onYouTubeIframeAPIReady(){
  player=new YT.Player('p',{videoId:${JSON.stringify(videoId)},
    playerVars:{start:${Math.floor(start)},playsinline:1,rel:0,origin:${JSON.stringify(ORIGIN)}},
    events:{onStateChange:function(e){if(e.data===0)send({type:'ended'})},onError:function(e){send({type:'error',code:e.data})}}});
  setInterval(function(){if(player&&player.getPlayerState&&player.getPlayerState()===1)send({type:'time',t:player.getCurrentTime()})},1000);
}
</script></body></html>`;

// An update reaching an app built before the WebView was added has no player: it sends the video to YouTube instead
const HAS_WEBVIEW = !!UIManager.getViewManagerConfig?.('RNCWebView');

/** A YouTube video through the IFrame Player API in a WebView: reports its time and its end, and can seek */
export const YouTubePlayer = forwardRef<YouTubePlayerHandle, YouTubePlayerProps>(({ videoId, start = 0, onTime, onEnded, onError, style }, ref) => {
    const webView = useRef<WebView>(null);
    // The start only matters when the video changes; later seeks go through the handle
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const html = useMemo(() => page(isVideoId(videoId) ? videoId : '', start), [videoId]);

    useImperativeHandle(ref, () => ({
        seekTo: (seconds: number) =>
            webView.current?.injectJavaScript(`player&&player.seekTo(${Math.floor(seconds)},true);player&&player.playVideo();true;`),
    }));

    if (!HAS_WEBVIEW) {
        return (
            <View style={[styles.frame, styles.fallback, style]}>
                <Text style={styles.fallbackText} onPress={() => Linking.openURL(`https://www.youtube.com/watch?v=${videoId}&t=${Math.floor(start)}s`)}>
                    ▶ YouTube
                </Text>
            </View>
        );
    }

    return (
        <View style={[styles.frame, style]}>
            <WebView
                key={videoId}
                ref={webView}
                source={{ html, baseUrl: ORIGIN }}
                originWhitelist={['*']}
                allowsInlineMediaPlayback
                allowsFullscreenVideo
                mediaPlaybackRequiresUserAction={false}
                javaScriptEnabled
                style={styles.webView}
                onMessage={event => {
                    try {
                        const message = JSON.parse(event.nativeEvent.data);
                        if (message.type === 'time') onTime?.(message.t);
                        if (message.type === 'ended') onEnded?.();
                        if (message.type === 'error') onError?.(Number(message.code));
                    } catch { }
                }}
            />
        </View>
    );
});

const styles = StyleSheet.create({
    frame: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000', overflow: 'hidden' },
    webView: { flex: 1, backgroundColor: '#000' },
    fallback: { alignItems: 'center', justifyContent: 'center' },
    fallbackText: { color: '#fff', fontSize: 18, fontWeight: '700', padding: 16 },
});
