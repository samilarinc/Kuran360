import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTheme } from '@/contexts/ThemeContext';
import { useReduceMotion } from '@/hooks/useReduceMotion';

const C = 100;
const LOBES = 16;
const LOBE_STEP = (2 * Math.PI) / LOBES;
const RAYS = 48;
const CORE_RADIUS = 33;
const LEVEL_INTERVAL_MS = 80;
const NATIVE_DRIVER = Platform.OS !== 'web';

const point = (radius: number, angle: number) =>
    `${(C + radius * Math.sin(angle)).toFixed(2)} ${(C - radius * Math.cos(angle)).toFixed(2)}`;

// Ogee lobes, tips on the star's points: each swells out of a valley and draws in to a sharp tip
const LOBE_PATH = `M${point(65, -LOBE_STEP / 2)}${Array.from({ length: LOBES }, (_, i) => {
    const tip = i * LOBE_STEP;
    return `C${point(77, tip - LOBE_STEP * 0.5)} ${point(74, tip - LOBE_STEP * 0.14)} ${point(82, tip)}`
        + `C${point(74, tip + LOBE_STEP * 0.14)} ${point(77, tip + LOBE_STEP * 0.5)} ${point(65, tip + LOBE_STEP / 2)}`;
}).join('')}Z`;

// One unbroken line through all sixteen points, five apart: the strapwork star of the illuminated opening pages
const STAR_PATH = `M${Array.from({ length: LOBES }, (_, i) => point(62, i * 5 * LOBE_STEP)).join('L')}Z`;

const diamond = (angle: number, inner: number, outer: number, halfAngle: number) => {
    const middle = inner + (outer - inner) * 0.4;
    return `M${point(inner, angle)}L${point(middle, angle + halfAngle)}L${point(outer, angle)}L${point(middle, angle - halfAngle)}Z`;
};

const LOBE_JEWELS_PATH = Array.from({ length: LOBES }, (_, i) => diamond(i * LOBE_STEP, 66, 73, 0.022)).join('');

// The fine spears (tığ) around the medallion: a long one off every lobe's tip, two short ones between
const raysPath = (from: number, to: number) =>
    Array.from({ length: to - from }, (_, i) => {
        const ray = from + i;
        const angle = (ray * 2 * Math.PI) / RAYS;
        return ray % 3 === 0 ? diamond(angle, 87, 100, 0.017) : diamond(angle, 86, 92, 0.012);
    }).join('');

interface ShamsaProps {
    size: number;
    /** still: at rest; listening: opens with the voice and sends out rings; searching: the star turns fast */
    state: 'still' | 'listening' | 'searching';
    /** 0–100: how many of the rays around it are gilded */
    progress: number;
    /** Loudness now, 0–1. Without it the medallion breathes slowly while listening */
    getLevel?: () => number;
    /** Drawn on the gold disc in the middle */
    children?: React.ReactNode;
}

/** The gilded sun medallion of a mushaf's opening pages, for a featured-green background */
export const Shamsa: React.FC<ShamsaProps> = ({ size, state, progress, getLevel, children }) => {
    const { theme } = useTheme();
    const reduceMotion = useReduceMotion();
    const turn = useRef(new Animated.Value(0)).current;
    const swell = useRef(new Animated.Value(0)).current;
    const echo = useRef(new Animated.Value(0)).current;
    const moving = state !== 'still' && !reduceMotion;
    const listening = state === 'listening' && !reduceMotion;

    useEffect(() => {
        if (!moving) return;
        // One lobe's turn looks the same as where it began, so the loop has no visible seam
        const loop = Animated.loop(Animated.timing(turn, {
            toValue: 1, duration: listening ? 2600 : 600, easing: Easing.linear, useNativeDriver: NATIVE_DRIVER,
        }));
        loop.start();
        return () => {
            loop.stop();
            turn.setValue(0);
        };
    }, [moving, listening, turn]);

    useEffect(() => {
        if (!listening) return;
        const loop = Animated.loop(Animated.timing(echo, {
            toValue: 1, duration: 2400, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE_DRIVER,
        }));
        loop.start();
        return () => {
            loop.stop();
            echo.setValue(0);
        };
    }, [listening, echo]);

    useEffect(() => {
        if (!listening) return;
        const swellTo = (toValue: number, duration: number) =>
            Animated.timing(swell, { toValue, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE_DRIVER });
        let stop: () => void;
        if (getLevel) {
            const timer = setInterval(() => swellTo(getLevel(), LEVEL_INTERVAL_MS).start(), LEVEL_INTERVAL_MS);
            stop = () => clearInterval(timer);
        } else {
            const breath = Animated.loop(Animated.sequence([swellTo(0.6, 1200), swellTo(0, 1200)]));
            breath.start();
            stop = () => breath.stop();
        }
        return () => {
            stop();
            swellTo(0, 200).start();
        };
    }, [listening, getLevel, swell]);

    const gold = theme.featuredIcon;
    const litRays = Math.round((Math.max(0, Math.min(100, progress)) / 100) * RAYS);
    const coreSize = (size * CORE_RADIUS) / C;
    const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${360 / LOBES}deg`] });
    const scale = swell.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] });
    // The star opens further than the lobes, up to their jewels
    const starScale = swell.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] });

    return (
        <View style={[styles.center, { width: size, height: size }]}>
            {listening && (
                <Animated.View
                    style={[StyleSheet.absoluteFill, styles.echo, {
                        borderRadius: size / 2,
                        borderColor: gold,
                        opacity: echo.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }),
                        transform: [{ scale: echo.interpolate({ inputRange: [0, 1], outputRange: [1, 1.5] }) }],
                    }]}
                />
            )}
            <Svg width={size} height={size} viewBox="0 0 200 200" style={StyleSheet.absoluteFill} accessible={false}>
                {litRays < RAYS && <Path d={raysPath(litRays, RAYS)} fill={gold} fillOpacity={0.35} />}
                {litRays > 0 && <Path d={raysPath(0, litRays)} fill={gold} stroke={gold} strokeWidth={0.8} strokeLinejoin="round" />}
            </Svg>
            <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ scale }] }]}>
                <Svg width={size} height={size} viewBox="0 0 200 200" accessible={false}>
                    <Path d={LOBE_PATH} fill={theme.featuredIconBackground} stroke={gold} strokeWidth={1.4} strokeLinejoin="round" />
                    <Path d={LOBE_JEWELS_PATH} fill={gold} />
                </Svg>
            </Animated.View>
            <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ scale: starScale }, { rotate }] }]}>
                <Svg width={size} height={size} viewBox="0 0 200 200" accessible={false}>
                    <Path d={STAR_PATH} fill={gold} fillOpacity={0.14} fillRule="evenodd" stroke={gold} strokeOpacity={0.75} strokeWidth={0.9} strokeLinejoin="round" />
                    <Circle cx={C} cy={C} r={CORE_RADIUS + 3} fill={theme.featured} stroke={gold} strokeWidth={0.8} />
                </Svg>
            </Animated.View>
            <View style={[styles.center, { width: coreSize, height: coreSize, borderRadius: coreSize / 2, backgroundColor: gold }]}>
                {children}
            </View>
        </View>
    );
};

const styles = StyleSheet.create({
    center: { alignItems: 'center', justifyContent: 'center' },
    echo: { borderWidth: 1.5 },
});
