import React, { useEffect, useRef } from 'react';
import { Animated, Platform, StyleSheet, View } from 'react-native';
import { RubElHizb } from '@/components/RubElHizb';
import { useTheme } from '@/contexts/ThemeContext';
import { useReduceMotion } from '@/hooks/useReduceMotion';

const SIZE = 26;
const DOT = 6;
const TURN_MS = 250;

/** The star beside a dua: gilded, with a small turn, once the dua has been said */
export const DuaStar: React.FC<{ gilded: boolean }> = ({ gilded }) => {
    const { theme } = useTheme();
    const reduceMotion = useReduceMotion();
    const turn = useRef(new Animated.Value(gilded ? 1 : 0)).current;

    useEffect(() => {
        const animation = Animated.timing(turn, {
            toValue: gilded ? 1 : 0,
            duration: reduceMotion ? 0 : TURN_MS,
            useNativeDriver: Platform.OS !== 'web',
        });
        animation.start();
        return () => animation.stop();
    }, [gilded, reduceMotion, turn]);

    const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '45deg'] });
    return (
        <Animated.View style={[styles.star, { transform: [{ rotate }] }]}>
            <RubElHizb size={SIZE} color={theme.accent} fill={gilded ? theme.accent : theme.background} />
            <View style={[styles.dot, { backgroundColor: gilded ? theme.background : theme.accent + '59' }]} />
        </Animated.View>
    );
};

const styles = StyleSheet.create({
    star: {
        width: SIZE,
        height: SIZE,
    },
    dot: {
        position: 'absolute',
        top: (SIZE - DOT) / 2,
        left: (SIZE - DOT) / 2,
        width: DOT,
        height: DOT,
        borderRadius: DOT / 2,
    },
});
