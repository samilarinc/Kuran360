import React, { useEffect, useRef } from 'react';
import { Animated, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemedStyles } from '@/contexts/ThemeContext';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';
import { SHADOW } from '@msarinc/ui';

interface UndoSnackbarProps {
    message: string;
    actionLabel: string;
    onAction: () => void;
    /** Called when the time is up (not after the action) */
    onTimeout: () => void;
    durationMs?: number;
}

/**
 * A short notice at the bottom of the screen with an undo button, e.g. "Removed · Undo".
 * Give it a new `key` for each action so its timer starts over.
 */
export const UndoSnackbar: React.FC<UndoSnackbarProps> = ({ message, actionLabel, onAction, onTimeout, durationMs = 5000 }) => {
    const styles = useThemedStyles(createStyles);
    const insets = useSafeAreaInsets();
    const opacity = useRef(new Animated.Value(0)).current;
    const onTimeoutRef = useRef(onTimeout);
    onTimeoutRef.current = onTimeout;

    useEffect(() => {
        Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: Platform.OS !== 'web' }).start();
        const timer = setTimeout(() => onTimeoutRef.current(), durationMs);
        return () => clearTimeout(timer);
    }, [opacity, durationMs]);

    return (
        <Animated.View style={[styles.wrap, { bottom: SPACING.lg + insets.bottom, opacity }]} pointerEvents="box-none">
            <View style={styles.bar} accessibilityLiveRegion="polite">
                <Text style={styles.message} numberOfLines={1}>{message}</Text>
                <TouchableOpacity onPress={onAction} hitSlop={8} accessibilityRole="button">
                    <Text style={styles.action}>{actionLabel}</Text>
                </TouchableOpacity>
            </View>
        </Animated.View>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    // Ink green with a gilded action, like the active segment of the segmented control
    wrap: {
        position: 'absolute',
        left: SPACING.md,
        right: SPACING.md,
        alignItems: 'center',
    },
    bar: {
        width: '100%',
        maxWidth: 520,
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.md,
        paddingVertical: SPACING.sm + SPACING.xs,
        paddingHorizontal: SPACING.md,
        borderRadius: RADIUS.md,
        backgroundColor: theme.featured,
        ...SHADOW.md,
    },
    message: {
        flex: 1,
        fontSize: FONT_SIZES.small + 2,
        color: theme.featuredText,
    },
    action: {
        fontSize: FONT_SIZES.small + 2,
        fontWeight: '700',
        color: theme.featuredIcon,
    },
});
