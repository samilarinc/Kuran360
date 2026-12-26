import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { View, StyleSheet } from 'react-native';
import type { YouTubePlayerHandle, YouTubePlayerProps } from './types';

export type { YouTubePlayerHandle } from './types';

let apiReady: Promise<any> | null = null;

/** Loads YouTube's IFrame Player API once */
const loadApi = () => {
    if (!apiReady) {
        apiReady = new Promise(resolve => {
            const w = window as any;
            if (w.YT?.Player) return resolve(w.YT);
            const previous = w.onYouTubeIframeAPIReady;
            w.onYouTubeIframeAPIReady = () => {
                previous?.();
                resolve(w.YT);
            };
            const script = document.createElement('script');
            script.src = 'https://www.youtube.com/iframe_api';
            // Offline: the next video tries again
            script.onerror = () => {
                script.remove();
                apiReady = null;
            };
            document.head.appendChild(script);
        });
    }
    return apiReady;
};

/** A YouTube video through the IFrame Player API: reports its time and its end, and can seek */
export const YouTubePlayer = forwardRef<YouTubePlayerHandle, YouTubePlayerProps>(({ videoId, start = 0, onTime, onEnded, onError, style }, ref) => {
    const host = useRef<HTMLDivElement>(null);
    const player = useRef<any>(null);
    const callbacks = useRef({ onTime, onEnded, onError });
    callbacks.current = { onTime, onEnded, onError };

    useImperativeHandle(ref, () => ({
        seekTo: (seconds: number) => {
            player.current?.seekTo?.(Math.floor(seconds), true);
            player.current?.playVideo?.();
        },
    }));

    useEffect(() => {
        let timer: ReturnType<typeof setInterval> | undefined;
        let cancelled = false;
        void loadApi().then(YT => {
            if (cancelled || !host.current) return;
            const target = document.createElement('div');
            host.current.replaceChildren(target);
            player.current = new YT.Player(target, {
                videoId,
                width: '100%',
                height: '100%',
                playerVars: { start: Math.floor(start), playsinline: 1, rel: 0 },
                events: {
                    onStateChange: (event: any) => {
                        if (event.data === YT.PlayerState.ENDED) callbacks.current.onEnded?.();
                    },
                    onError: (event: any) => callbacks.current.onError?.(Number(event.data)),
                },
            });
            timer = setInterval(() => {
                const p = player.current;
                if (p?.getPlayerState?.() === YT.PlayerState.PLAYING) callbacks.current.onTime?.(p.getCurrentTime());
            }, 1000);
        });
        return () => {
            cancelled = true;
            if (timer) clearInterval(timer);
            player.current?.destroy?.();
            player.current = null;
        };
        // A new player per video; the start only matters when the video changes
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [videoId]);

    return (
        <View style={[styles.frame, style]}>
            <div ref={host} style={{ position: 'absolute', inset: 0 }} />
        </View>
    );
});

const styles = StyleSheet.create({
    frame: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000', overflow: 'hidden' },
});
