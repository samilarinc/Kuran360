import { Animated, Platform } from 'react-native';

/**
 * The minute the scene shows and how far it has zoomed in on a prayer time, kept outside React: on phones the native
 * side moves the scene from the two values, in the browser `Driven` writes the few styles itself. Listeners are
 * called at most once a frame.
 */
export interface SunClock {
    time: Animated.Value;
    zoom: Animated.Value;
    /** 1 - zoom */
    away: Animated.AnimatedInterpolation<number>;
    get: () => { minute: number; zoom: number };
    set: (minute: number, zoom?: number) => void;
    /** Moves through the steps one after another; any `set` from outside ends it */
    glide: (steps: GlideStep[], done?: () => void) => void;
    stop: () => void;
    subscribe: (listener: () => void) => () => void;
}

export interface GlideStep {
    minute: number;
    zoom: number;
    ms: number;
}

const ease = (share: number) => (share < 0.5 ? 2 * share * share : 1 - (2 - 2 * share) ** 2 / 2);

export const createSunClock = (minute: number): SunClock => {
    const time = new Animated.Value(minute);
    const zoom = new Animated.Value(0);
    const away = zoom.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
    let now = { minute, zoom: 0 };
    let notice: number | null = null;
    let gliding: number | null = null;
    const listeners = new Set<() => void>();

    if (Platform.OS !== 'web') {
        // A value moves on the native side only once a native animation has run on it
        Animated.timing(time, { toValue: minute, duration: 0, useNativeDriver: true }).start();
        Animated.timing(zoom, { toValue: 0, duration: 0, useNativeDriver: true }).start();
    }

    const tell = () => {
        notice = null;
        listeners.forEach(listener => listener());
    };
    const put = (next: { minute: number; zoom: number }) => {
        if (Platform.OS !== 'web') {
            if (next.minute !== now.minute) time.setValue(next.minute);
            if (next.zoom !== now.zoom) zoom.setValue(next.zoom);
        }
        now = next;
    };
    const stop = () => {
        if (gliding !== null) cancelAnimationFrame(gliding);
        gliding = null;
    };

    return {
        time, zoom, away, stop,
        get: () => now,
        set: (next, nextZoom = now.zoom) => {
            stop();
            put({ minute: next, zoom: nextZoom });
            notice ??= requestAnimationFrame(tell);
        },
        glide: (steps, done) => {
            stop();
            let index = 0;
            let from = now;
            let began: number | null = null;
            const frame = (at: number) => {
                began ??= at;
                const step = steps[index];
                const share = step.ms <= 0 ? 1 : Math.min(1, (at - began) / step.ms);
                const moved = ease(share);
                put(share === 1 ? { minute: step.minute, zoom: step.zoom } : {
                    minute: from.minute + (step.minute - from.minute) * moved,
                    zoom: from.zoom + (step.zoom - from.zoom) * moved,
                });
                listeners.forEach(listener => listener());
                if (share === 1) {
                    index += 1;
                    from = now;
                    began = at;
                }
                gliding = index < steps.length ? requestAnimationFrame(frame) : null;
                if (gliding === null) done?.();
            };
            gliding = requestAnimationFrame(frame);
        },
        subscribe: listener => {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        },
    };
};
