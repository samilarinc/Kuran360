import { useRef } from 'react';
import { Animated, Dimensions, Easing, GestureResponderEvent, PanResponder, PanResponderGestureState, Platform } from 'react-native';
import { useReduceMotion } from '@/hooks/useReduceMotion';

/** Swipes starting this close to a screen edge belong to the system (Android's back gesture) */
const EDGE_GUARD = 20;
/** Travel before a horizontal swipe claims the touch, and how much it must outweigh the vertical one */
const CLAIM_DISTANCE = 12;
const HORIZONTAL_DOMINANCE = 1.5;
/** The page follows the finger only a little, up to this far */
const FOLLOW_RATIO = 0.35;
const FOLLOW_MAX = 56;
const TURN_DISTANCE = 80;
const SETTLE_MS = 200;

interface PageSwipeOptions {
    canNext: boolean;
    canPrevious: boolean;
    onNext: () => void;
    onPrevious: () => void;
}

/** On the web a mouse drag selects text: only touches turn pages there */
const isMouseOnWeb = (e: GestureResponderEvent) =>
    Platform.OS === 'web' && !String((e.nativeEvent as { type?: string }).type ?? '').startsWith('touch');

const hasWebSelection = () =>
    Platform.OS === 'web' && typeof window !== 'undefined' && !!window.getSelection?.()?.toString();

/**
 * Turns pages with a horizontal swipe, the way the mushaf's verse swipe does (VerseSwipeStage): dragging to the
 * right goes to the next page, to the left back. Vertical scrolling, taps, pinches, text selection and swipes from
 * the screen edges are left alone. Spread `panHandlers` on the page and translate it by `translateX`.
 */
export const usePageSwipe = ({ canNext, canPrevious, onNext, onPrevious }: PageSwipeOptions) => {
    const reduceMotion = useReduceMotion();
    const translateX = useRef(new Animated.Value(0)).current;

    // The pan responder is created once; it reads the latest options through this ref
    const latest = useRef({ canNext, canPrevious, onNext, onPrevious, reduceMotion });
    latest.current = { canNext, canPrevious, onNext, onPrevious, reduceMotion };

    const follow = (dx: number) => Math.max(-FOLLOW_MAX, Math.min(FOLLOW_MAX, dx * FOLLOW_RATIO));

    const settle = () =>
        Animated.timing(translateX, { toValue: 0, duration: SETTLE_MS, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();

    const shouldClaim = (e: GestureResponderEvent, g: PanResponderGestureState) => {
        if (g.numberActiveTouches > 1 || isMouseOnWeb(e) || hasWebSelection()) return false;
        const width = Dimensions.get('window').width;
        if (g.x0 < EDGE_GUARD || g.x0 > width - EDGE_GUARD) return false;
        return Math.abs(g.dx) > CLAIM_DISTANCE && Math.abs(g.dx) > Math.abs(g.dy) * HORIZONTAL_DOMINANCE;
    };

    const pan = useRef(PanResponder.create({
        // The page is a ScrollView, which takes every touch on a phone before a parent's bubbling check: a
        // horizontal swipe is claimed on the way down (capture), vertical moves still reach the scroll
        onMoveShouldSetPanResponder: shouldClaim,
        onMoveShouldSetPanResponderCapture: shouldClaim,
        onPanResponderMove: (_, g) => {
            const { canNext: next, canPrevious: previous, reduceMotion: still } = latest.current;
            if (still) return;
            // Rubber band at the first and last pages
            const blocked = (g.dx > 0 && !next) || (g.dx < 0 && !previous);
            translateX.setValue(follow(blocked ? g.dx * 0.25 : g.dx));
        },
        onPanResponderRelease: (_, g) => {
            const { canNext: next, canPrevious: previous, onNext: goNext, onPrevious: goPrevious, reduceMotion: still } = latest.current;
            const forward = g.dx > 0;
            const passed = Math.abs(g.dx) > TURN_DISTANCE || (Math.abs(g.vx) > 0.4 && Math.abs(g.dx) > 24);
            if (!passed || (forward && !next) || (!forward && !previous) || g.numberActiveTouches > 1) {
                settle();
                return;
            }
            (forward ? goNext : goPrevious)();
            if (still) {
                translateX.setValue(0);
                return;
            }
            // The new page settles in from the side the turn came from
            translateX.setValue(forward ? -FOLLOW_MAX / 2 : FOLLOW_MAX / 2);
            settle();
        },
        onPanResponderTerminate: settle,
    })).current;

    return { panHandlers: pan.panHandlers, translateX };
};
