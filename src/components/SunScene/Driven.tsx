import React, { useMemo } from 'react';
import { Animated } from 'react-native';
import type { Track } from '@/utils/sunScene';
import type { DrivenProps } from './Driven.types';
import type { SunClock } from './sunClock';

const animated = ({ time, zoom, away }: SunClock, { at, day, focus }: Track) => {
    const whole = time.interpolate({ inputRange: at, outputRange: day, extrapolate: 'clamp' });
    if (!focus) return whole;
    const close = time.interpolate({ inputRange: focus.at, outputRange: focus.to, extrapolate: 'clamp' });
    return Animated.add(Animated.multiply(whole, away), Animated.multiply(close, zoom));
};

/** A view that follows the sun's clock without React: its moves are worked out on the native side */
export const Driven: React.FC<DrivenProps> = ({ clock, x, y, rotate, scale, scaleX, opacity, only, reachable, style, children }) => {
    const driven = useMemo(() => {
        const shown = only && (only === 'focus' ? clock.zoom : clock.away);
        const seen = opacity && animated(clock, opacity);
        const transform: object[] = [];
        if (x) transform.push({ translateX: animated(clock, x) });
        if (y) transform.push({ translateY: animated(clock, y) });
        if (rotate) transform.push({ rotate: clock.time.interpolate({ inputRange: rotate.at, outputRange: rotate.day.map(degrees => `${degrees}deg`), extrapolate: 'clamp' }) });
        if (scale) transform.push({ scale: animated(clock, scale) });
        if (scaleX) transform.push({ scaleX: animated(clock, scaleX) });
        return {
            ...(seen || shown ? { opacity: seen && shown ? Animated.multiply(seen, shown) : seen ?? shown } : {}),
            ...(transform.length ? { transform } : {}),
        };
    }, [clock, x, y, rotate, scale, scaleX, opacity, only]);
    return <Animated.View pointerEvents={reachable ? 'box-none' : 'none'} style={[style, driven as object]}>{children}</Animated.View>;
};
