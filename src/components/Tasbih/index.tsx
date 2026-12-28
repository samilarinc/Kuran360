import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
    Animated, Easing, GestureResponderEvent, PanResponder, Platform, Pressable, StyleSheet, Text, View, ViewStyle,
    useWindowDimensions,
} from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { FONT_SIZES, Theme } from '@/theme';
import {
    BEAD, Cord, countsOnRelease, FADE, hangCord, isPullStart, itemPath, passesPull, passesPullBack, pullProgress,
    StrandItem, undoesOnRelease, visibleItems,
} from './strand';

const isWeb = Platform.OS === 'web';
const SLIDE_MS = 170;
// A longer way (reset, another step) slides only its last beads
const MAX_SLIDE = 2;
/** Touches starting this close to the window's sides belong to the system's back gesture */
const EDGE = 24;
/** A browser sends the click of a drag right after it ends */
const CLICK_AFTER_DRAG_MS = 300;

const SHORT_WINDOW = 700;
// The cord is hung TOP below the area's upper edge
const TOP = BEAD / 2 + 2;
const REGULAR = { sag: 98, count: 56 };
const COMPACT = { sag: 80, count: 44 };

const HEAD_WIDTH = 24;
const HEAD_HEIGHT = 70;
const HEAD_CORD_Y = 5;
const SEPARATOR_WIDTH = 10;
const SEPARATOR_HEIGHT = 24;

interface TasbihProps {
    /** Beads per step on this cord, from strandOf; mount it again (key) for another cord */
    lengths: number[];
    /** Beads pulled on the whole cord */
    pulled: number;
    /** Shown in the bow of the cord: the count of the current step */
    count: number;
    /** 0 for none */
    target: number;
    onCount: () => void;
    /** Takes the last bead back */
    onUndo: () => void;
    /** Every bead is over: they only go back */
    finished?: boolean;
    disabled?: boolean;
    accessibilityLabel: string;
}

/** The long head piece with its tassel, hanging from the cord */
const HeadPiece: React.FC<{ theme: Theme }> = ({ theme }) => (
    <Svg width={HEAD_WIDTH} height={HEAD_HEIGHT} viewBox="0 0 20 58">
        <Path d="M10 2C13.6 6 15.2 12 13.6 19L12 29H8L6.4 19C4.8 12 6.4 6 10 2Z" fill={theme.primary} />
        <Rect x={6.4} y={18} width={7.2} height={1.6} fill={theme.accent} />
        <Rect x={7} y={29} width={6} height={3.4} rx={1.2} fill={theme.accent} />
        <Path
            d="M8 32.4C7 41 6 49 4 56M9.2 32.4C8.8 41 8.2 49 7.4 57M10 32.4V57.4M10.8 32.4C11.2 41 11.8 49 12.6 57M12 32.4C13 41 14 49 16 56"
            stroke={theme.accent}
            strokeWidth={1.1}
            strokeLinecap="round"
            fill="none"
        />
    </Svg>
);

interface StrandPieceProps {
    order: number;
    kind: StrandItem['kind'];
    lengths: number[];
    cord: Cord;
    position: Animated.Value;
}

/** One bead or marker. It follows the strand position by itself, so counting does not render the others again. */
const StrandPiece: React.FC<StrandPieceProps> = React.memo(({ order, kind, lengths, cord, position }) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    const motion = useMemo(() => {
        const path = itemPath(cord, lengths, { order, kind });
        const follow = (outputRange: number[] | string[]) =>
            position.interpolate({ inputRange: path.positions, outputRange, extrapolate: 'clamp' });
        const move = [
            { translateX: follow(path.x.map(x => x + cord.halfWidth)) },
            { translateY: follow(path.y.map(y => y + TOP)) },
        ];
        return {
            opacity: follow(path.opacity),
            transform: kind === 'separator' ? [...move, { rotate: follow(path.angle.map(degrees => `${degrees.toFixed(2)}deg`)) }] : move,
        };
    }, [cord, lengths, order, kind, position]);

    return (
        <Animated.View style={[styles.piece, styles[kind], motion]}>
            {kind === 'bead' && <View style={styles.beadLight} />}
            {kind === 'head' && <HeadPiece theme={theme} />}
        </Animated.View>
    );
});
StrandPiece.displayName = 'StrandPiece';

const CordLine: React.FC<{ width: number; sag: number }> = React.memo(({ width, sag }) => {
    const { theme } = useTheme();
    const fade = FADE / width;
    return (
        <Svg width={width} height={TOP + sag + 2} style={styles.cord}>
            <Defs>
                <LinearGradient id="tasbihCord" x1={0} y1={0} x2={width} y2={0} gradientUnits="userSpaceOnUse">
                    <Stop offset={0} stopColor={theme.accent} stopOpacity={0} />
                    <Stop offset={fade} stopColor={theme.accent} stopOpacity={1} />
                    <Stop offset={1 - fade} stopColor={theme.accent} stopOpacity={1} />
                    <Stop offset={1} stopColor={theme.accent} stopOpacity={0} />
                </LinearGradient>
            </Defs>
            <Path
                d={`M0 ${TOP}Q${width / 2} ${TOP + 2 * sag} ${width} ${TOP}`}
                stroke="url(#tasbihCord)"
                strokeWidth={1.5}
                fill="none"
            />
        </Svg>
    );
});
CordLine.displayName = 'CordLine';

/**
 * Prayer beads as a counter. The pulled beads rest on the left of a stretch of bare cord and the waiting ones on the
 * right; a tap anywhere, or pulling a bead across, counts one. Pulling to the right takes one back.
 */
export const Tasbih: React.FC<TasbihProps> = ({
    lengths, pulled, count, target, onCount, onUndo, finished = false, disabled = false, accessibilityLabel,
}) => {
    const themed = useThemedStyles(createStyles);
    const reduceMotion = useReduceMotion();
    const { height: windowHeight, width: windowWidth } = useWindowDimensions();
    const [width, setWidth] = useState(0);
    const { sag, count: countSize } = windowHeight < SHORT_WINDOW ? COMPACT : REGULAR;
    const cord = useMemo(() => (width > 0 ? hangCord(width, sag) : null), [width, sag]);

    // The same lengths come as a new array on every count; one identity keeps the beads from rendering again
    const lengthsKey = lengths.join();
    const strung = useRef({ key: lengthsKey, lengths });
    if (strung.current.key !== lengthsKey) strung.current = { key: lengthsKey, lengths };

    const position = useRef(new Animated.Value(pulled)).current;
    const shown = useRef(pulled);
    const drag = useRef({ active: false, moved: false, forward: true, back: false, start: 0, lead: 0, touchedAt: 0, endedAt: 0 }).current;
    const fingers = useRef(0);

    // The pan responder is created once; it reads the latest props through this ref
    const latest = useRef({ pulled, onCount, onUndo, finished, disabled, reduceMotion, windowWidth });
    latest.current = { pulled, onCount, onUndo, finished, disabled, reduceMotion, windowWidth };

    const settle = () => {
        const { pulled: toValue, reduceMotion: still } = latest.current;
        if (still) {
            position.setValue(toValue);
            return;
        }
        Animated.timing(position, {
            toValue, duration: SLIDE_MS, easing: Easing.out(Easing.quad), useNativeDriver: !isWeb,
        }).start();
    };

    useLayoutEffect(() => {
        const steps = pulled - shown.current;
        shown.current = pulled;
        // While a bead is held it follows the finger, and settles when let go
        if (steps === 0 || drag.active) return;
        if (Math.abs(steps) > MAX_SLIDE) position.setValue(pulled - Math.sign(steps) * MAX_SLIDE);
        settle();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pulled]);

    const release = () => {
        drag.active = false;
        drag.endedAt = Date.now();
        settle();
    };

    const pan = useRef(PanResponder.create({
        onStartShouldSetPanResponderCapture: () => {
            drag.touchedAt = Date.now();
            drag.endedAt = 0;
            return false;
        },
        onMoveShouldSetPanResponder: (_, g) => {
            const startX = g.moveX - g.dx;
            // The pan's own distance starts at zero once it is granted
            drag.lead = g.dx;
            return !latest.current.disabled && g.numberActiveTouches === 1 && isPullStart(g.dx, g.dy)
                && startX > EDGE && startX < latest.current.windowWidth - EDGE;
        },
        onPanResponderGrant: () => {
            drag.active = true;
            drag.moved = false;
            drag.start = latest.current.pulled;
            // Which ways are open is settled here: the count changes under the finger halfway
            drag.forward = !latest.current.finished;
            drag.back = drag.start > 0;
            position.stopAnimation();
        },
        onPanResponderMove: (_, g) => {
            if (!drag.moved && !latest.current.disabled) {
                if (drag.forward && passesPull(g.dx)) {
                    drag.moved = true;
                    drag.back = false;
                    latest.current.onCount();
                } else if (drag.back && passesPullBack(g.dx)) {
                    drag.moved = true;
                    drag.forward = false;
                    latest.current.onUndo();
                }
            }
            if (!latest.current.reduceMotion) position.setValue(drag.start + pullProgress(g.dx, drag.forward, drag.back));
        },
        onPanResponderRelease: (_, g) => {
            release();
            if (drag.moved || latest.current.disabled) return;
            const dx = drag.lead + g.dx;
            if (drag.forward && countsOnRelease(dx, g.vx, Date.now() - drag.touchedAt)) latest.current.onCount();
            else if (drag.back && undoesOnRelease(dx, g.vx)) latest.current.onUndo();
        },
        onPanResponderTerminate: release,
        onPanResponderTerminationRequest: () => false,
    })).current;

    const press = () => {
        if (drag.active || Date.now() - drag.endedAt < CLICK_AFTER_DRAG_MS) return;
        onCount();
    };

    // Two thumbs tapping in turn overlap: the press only ends with the last finger, so the earlier ones count here
    const liftFinger = (e: GestureResponderEvent) => {
        fingers.current = Math.max(0, fingers.current - e.nativeEvent.changedTouches.length);
        if (fingers.current > 0 && !drag.active && !disabled && !finished) onCount();
    };

    const total = target > 0 ? `${count} / ${target}` : String(count);
    return (
        <View
            style={[styles.area, { height: TOP + sag + HEAD_HEIGHT }]}
            onLayout={e => setWidth(e.nativeEvent.layout.width)}
            onTouchStart={e => { fingers.current += e.nativeEvent.changedTouches.length; }}
            onTouchEnd={liftFinger}
            onTouchCancel={() => { fingers.current = 0; }}
            {...pan.panHandlers}
        >
            <Pressable
                style={styles.fill}
                onPress={press}
                disabled={disabled || finished}
                accessibilityRole="button"
                // Browsers read no value on a button, so there the count is part of the label
                accessibilityLabel={isWeb ? `${accessibilityLabel}, ${total}` : accessibilityLabel}
                accessibilityValue={isWeb ? undefined : { text: total }}
            >
                <View style={styles.strand} pointerEvents="none">
                    {cord && <CordLine width={width} sag={sag} />}
                    {cord && visibleItems(strung.current.lengths, pulled, cord.reach).map(({ order, kind }) => (
                        <StrandPiece
                            key={`${kind}${order}`}
                            order={order}
                            kind={kind}
                            lengths={strung.current.lengths}
                            cord={cord}
                            position={position}
                        />
                    ))}
                    <View style={[styles.countBlock, { height: TOP + sag - BEAD / 2 }]}>
                        <Text
                            style={[themed.count, { fontSize: countSize, lineHeight: countSize * 1.1 }]}
                            maxFontSizeMultiplier={1.1}
                        >
                            {count}
                        </Text>
                        {target > 0 && <Text style={themed.target} maxFontSizeMultiplier={1.1}>/ {target}</Text>}
                    </View>
                </View>
            </Pressable>
        </View>
    );
};

const styles = StyleSheet.create({
    area: {
        alignSelf: 'stretch',
        // Sideways drags are the beads'; the browser keeps vertical scrolling
        ...(isWeb ? ({ touchAction: 'pan-y', userSelect: 'none' } as unknown as ViewStyle) : {}),
    },
    fill: {
        flex: 1,
    },
    strand: {
        ...StyleSheet.absoluteFillObject,
    },
    cord: {
        position: 'absolute',
        top: 0,
        left: 0,
    },
    countBlock: {
        alignItems: 'center',
        justifyContent: 'center',
    },
});

const createStyles = (theme: Theme) => StyleSheet.create({
    // Pieces sit on the area's top left corner, by the point that rides the cord, and are moved from there
    piece: {
        position: 'absolute',
    },
    bead: {
        left: -BEAD / 2,
        top: -BEAD / 2,
        width: BEAD,
        height: BEAD,
        borderRadius: BEAD / 2,
        // The page color parts touching beads
        borderWidth: 1,
        borderColor: theme.background,
        backgroundColor: theme.primary,
    },
    beadLight: {
        position: 'absolute',
        left: 7,
        top: 5,
        width: 9,
        height: 5,
        borderRadius: 3,
        backgroundColor: theme.headerText,
        opacity: 0.28,
        transform: [{ rotate: '-35deg' }],
    },
    separator: {
        left: -SEPARATOR_WIDTH / 2,
        top: -SEPARATOR_HEIGHT / 2,
        width: SEPARATOR_WIDTH,
        height: SEPARATOR_HEIGHT,
        borderRadius: SEPARATOR_WIDTH / 2,
        backgroundColor: theme.accent,
    },
    head: {
        left: -HEAD_WIDTH / 2,
        top: -HEAD_CORD_Y,
        width: HEAD_WIDTH,
        height: HEAD_HEIGHT,
    },
    count: {
        fontWeight: '700',
        color: theme.text,
        fontVariant: ['tabular-nums'],
    },
    target: {
        fontSize: FONT_SIZES.medium,
        color: theme.textSecondary,
        fontVariant: ['tabular-nums'],
    },
});
