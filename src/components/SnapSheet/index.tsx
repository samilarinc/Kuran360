import React, { ReactNode, useEffect, useMemo, useRef } from 'react';
import { Animated, PanResponder, Platform, StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { SHADOW } from '@msarinc/ui';
import { RADIUS, SPACING, Theme } from '@/theme';

interface SnapSheetProps {
    /** The heights the sheet rests at, lowest first, in px */
    heights: number[];
    /** Which of heights the sheet is at */
    index: number;
    onIndexChange: (index: number) => void;
    /** The sheet's top: dragging it moves the sheet between its heights */
    header: ReactNode;
    /** What sits on top of the sheet's upper edge and moves with it, e.g. a map's controls */
    above?: ReactNode;
    children: ReactNode;
    style?: StyleProp<ViewStyle>;
}

/** How far a flick carries the sheet past where the finger let go, per px/ms of speed */
const FLING = 120;
/** A drag shorter than this stays a tap on whatever is under the finger */
const DRAG_SLOP = 6;
/** The height of the strip above the sheet that holds `above`: room for a pill of controls and its margin */
const ABOVE_HEIGHT = 80;

/**
 * A sheet pinned to the bottom of its parent that rests at a few heights: dragged by its header, or stepped by a tap on its
 * handle. Its height (not a translation) changes, so a scrolling body inside it always ends at the sheet's bottom edge.
 */
export const SnapSheet: React.FC<SnapSheetProps> = ({ heights, index, onIndexChange, header, above, children, style }) => {
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const target = heights[Math.min(index, heights.length - 1)] ?? 0;
    const height = useRef(new Animated.Value(target)).current;
    const current = useRef(target);
    const props = useRef({ heights, index, onIndexChange });
    props.current = { heights, index, onIndexChange };

    useEffect(() => {
        const id = height.addListener(({ value }) => { current.current = value; });
        return () => height.removeListener(id);
    }, [height]);

    const settle = (to: number) =>
        Animated.spring(height, { toValue: to, useNativeDriver: false, bounciness: 0, speed: 16 }).start();

    useEffect(() => {
        settle(target);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [target]);

    const pan = useMemo(() => {
        let start = 0;
        return PanResponder.create({
            onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dy) > DRAG_SLOP && Math.abs(g.dy) > Math.abs(g.dx),
            onPanResponderGrant: () => {
                height.stopAnimation();
                start = current.current;
            },
            onPanResponderMove: (_, g) => {
                const { heights: list } = props.current;
                height.setValue(Math.max(list[0], Math.min(list[list.length - 1], start - g.dy)));
            },
            onPanResponderRelease: (_, g) => {
                const { heights: list, index: at, onIndexChange: change } = props.current;
                const aim = start - g.dy - g.vy * FLING;
                let nearest = 0;
                list.forEach((h, i) => { if (Math.abs(h - aim) < Math.abs(list[nearest] - aim)) nearest = i; });
                if (nearest === at) settle(list[at]);
                else change(nearest);
            },
            onPanResponderTerminate: () => settle(props.current.heights[props.current.index]),
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [height]);

    // A tap on the handle opens the sheet one step further; from the top it steps back down
    const stepHandle = () => onIndexChange(index < heights.length - 1 ? index + 1 : Math.max(0, index - 1));

    return (
        <>
            {above && <Animated.View style={[styles.above, { bottom: height }]} pointerEvents="box-none">{above}</Animated.View>}
            <Animated.View style={[styles.sheet, { height }, style]}>
                <View {...pan.panHandlers} style={styles.grip}>
                    <TouchableOpacity
                        style={styles.handleArea}
                        onPress={stepHandle}
                        accessibilityRole="button"
                        accessibilityLabel={t(index < heights.length - 1 ? 'common.expand' : 'common.collapse')}
                    >
                        <View style={styles.handle} />
                    </TouchableOpacity>
                    {header}
                </View>
                <View style={styles.body}>{children}</View>
            </Animated.View>
        </>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) =>
    StyleSheet.create({
        sheet: {
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: theme.background,
            borderTopLeftRadius: RADIUS.lg,
            borderTopRightRadius: RADIUS.lg,
            borderTopWidth: 1,
            borderColor: theme.border,
            ...SHADOW.md,
        },
        // A sibling resting on the sheet's upper edge (not a child: Android takes no touches outside a view's bounds).
        // It has a real height so what it holds stays inside its bounds; touches beside the content pass through (box-none)
        above: {
            position: 'absolute',
            left: 0,
            right: 0,
            height: ABOVE_HEIGHT,
        },
        // The browser must neither scroll the page nor select text while the header is dragged up or down; sideways stays its own
        grip: Platform.OS === 'web' ? ({ touchAction: 'pan-x', userSelect: 'none' } as unknown as ViewStyle) : {},
        handleArea: {
            alignSelf: 'stretch',
            alignItems: 'center',
            paddingBottom: SPACING.xs,
        },
        handle: {
            ...common.sheetHandle,
            width: 40,
        },
        body: {
            flex: 1,
            overflow: 'hidden',
        },
    });
