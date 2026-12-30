import React, { forwardRef, useCallback, useEffect, useRef, useState } from 'react';
import {
    Animated,
    FlatList as RNFlatList,
    LayoutChangeEvent,
    NativeScrollEvent,
    NativeSyntheticEvent,
    Platform,
    ScrollView as RNScrollView,
    View,
} from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { guideLists } from '@/services/guide';

const THUMB_WIDTH = 4;
const THUMB_MIN_HEIGHT = 36;
const THUMB_INSET = 2;
const FADE_IN_MS = 120;
const FADE_OUT_MS = 350;
const IDLE_MS = 900;

/**
 * Wraps a vertical ScrollView / FlatList with a slim rounded scroll thumb that fades in while scrolling.
 * The wrapper takes the list's own style, so the layout stays as it was. The web keeps the browser's
 * (CSS-styled) scrollbar, and horizontal lists are left alone.
 */
function withScrollbar<P extends Record<string, any>>(Component: React.ComponentType<any>) {
    const Scrollable = forwardRef<any, P>((props, ref) => {
        if (Platform.OS === 'web' || props.horizontal) return <Component ref={ref} {...props} />;
        return <WithThumb Component={Component} forwardedRef={ref} {...props} />;
    });
    Scrollable.displayName = `Scrollbar(${(Component as any).displayName || (Component as any).name || 'List'})`;
    return Scrollable;
}

const WithThumb: React.FC<any> = ({ Component, forwardedRef, style, onScroll, onLayout, onContentSizeChange,
    onScrollBeginDrag, onScrollEndDrag, onMomentumScrollEnd, scrollEventThrottle, ...rest }) => {
    const { theme } = useTheme();
    const [layoutHeight, setLayoutHeight] = useState(0);
    const [contentHeight, setContentHeight] = useState(0);
    const offset = useRef(new Animated.Value(0)).current;
    const opacity = useRef(new Animated.Value(0)).current;
    const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const box = useRef<View>(null);
    const list = useRef<any>(null);
    const position = useRef(0);
    const setList = useCallback((node: any) => {
        list.current = node;
        if (typeof forwardedRef === 'function') forwardedRef(node);
        else if (forwardedRef) forwardedRef.current = node;
    }, [forwardedRef]);

    // The guided tours scroll to controls further down
    useEffect(() => {
        if (!box.current) return;
        const entry = {
            box: box.current,
            scrollBy: (distance: number) => {
                const y = Math.max(0, position.current + distance);
                if (list.current?.scrollToOffset) list.current.scrollToOffset({ offset: y, animated: false });
                else list.current?.scrollTo?.({ y, animated: false });
            },
        };
        guideLists.add(entry);
        return () => { guideLists.delete(entry); };
    }, []);

    useEffect(() => () => { if (hideTimer.current) clearTimeout(hideTimer.current); }, []);

    const show = useCallback(() => {
        if (hideTimer.current) clearTimeout(hideTimer.current);
        Animated.timing(opacity, { toValue: 1, duration: FADE_IN_MS, useNativeDriver: true }).start();
    }, [opacity]);

    const hideSoon = useCallback(() => {
        if (hideTimer.current) clearTimeout(hideTimer.current);
        hideTimer.current = setTimeout(() => {
            Animated.timing(opacity, { toValue: 0, duration: FADE_OUT_MS, useNativeDriver: true }).start();
        }, IDLE_MS);
    }, [opacity]);

    const range = contentHeight - layoutHeight;
    const scrollable = layoutHeight > 0 && range > 1;
    const thumbHeight = scrollable ? Math.max(THUMB_MIN_HEIGHT, (layoutHeight * layoutHeight) / contentHeight) : 0;
    const travel = Math.max(0, layoutHeight - thumbHeight - THUMB_INSET * 2);

    const translateY = offset.interpolate({
        inputRange: [0, Math.max(range, 1)],
        outputRange: [THUMB_INSET, THUMB_INSET + travel],
        extrapolate: 'clamp',
    });

    return (
        // Same default as RN's own ScrollView/FlatList, so a list without a style still fills and shrinks to its parent
        <View ref={box} collapsable={false} style={[{ flexGrow: 1, flexShrink: 1 }, style]}>
            <Component
                ref={setList}
                {...rest}
                showsVerticalScrollIndicator={false}
                scrollEventThrottle={scrollEventThrottle ?? 16}
                onLayout={(e: LayoutChangeEvent) => { setLayoutHeight(e.nativeEvent.layout.height); onLayout?.(e); }}
                onContentSizeChange={(w: number, h: number) => { setContentHeight(h); onContentSizeChange?.(w, h); }}
                onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => {
                    position.current = e.nativeEvent.contentOffset.y;
                    offset.setValue(position.current);
                    onScroll?.(e);
                }}
                onScrollBeginDrag={(e: any) => { show(); onScrollBeginDrag?.(e); }}
                onScrollEndDrag={(e: any) => { hideSoon(); onScrollEndDrag?.(e); }}
                onMomentumScrollBegin={show}
                onMomentumScrollEnd={(e: any) => { hideSoon(); onMomentumScrollEnd?.(e); }}
            />
            {scrollable && (
                <Animated.View
                    pointerEvents="none"
                    style={{
                        position: 'absolute',
                        top: 0,
                        right: THUMB_INSET,
                        width: THUMB_WIDTH,
                        height: thumbHeight,
                        borderRadius: THUMB_WIDTH / 2,
                        backgroundColor: theme.textSecondary,
                        opacity: opacity.interpolate({ inputRange: [0, 1], outputRange: [0, 0.55] }),
                        transform: [{ translateY }],
                    }}
                />
            )}
        </View>
    );
};

export const ScrollView = withScrollbar<any>(RNScrollView) as unknown as typeof RNScrollView;
export type ScrollView = RNScrollView;
export const FlatList = withScrollbar<any>(RNFlatList) as unknown as typeof RNFlatList;
export type FlatList<T = any> = RNFlatList<T>;
