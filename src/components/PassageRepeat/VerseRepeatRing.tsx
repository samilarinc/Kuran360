import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { FONT_SIZES, Theme } from '@/theme';

export const RING_SIZE = 56;
const CENTER = RING_SIZE / 2;
const RADIUS = 24;
const STROKE = 3;
/** Degrees left open between two plays; less when there are many, so they stay longer than their gaps */
const gapFor = (plays: number) => Math.min(16, 120 / plays);

const point = (degrees: number) => {
    const angle = ((degrees - 90) * Math.PI) / 180;
    return `${(CENTER + RADIUS * Math.cos(angle)).toFixed(2)} ${(CENTER + RADIUS * Math.sin(angle)).toFixed(2)}`;
};

const arc = (index: number, plays: number) => {
    const gap = gapFor(plays);
    const step = 360 / plays;
    return `M ${point(index * step + gap / 2)} A ${RADIUS} ${RADIUS} 0 ${step - gap > 180 ? 1 : 0} 1 ${point((index + 1) * step - gap / 2)}`;
};

interface VerseRepeatRingProps {
    number: number;
    /** Among the verses to repeat */
    chosen: boolean;
    current: boolean;
    /** How many times the verse is read: the ring has one piece for each */
    plays: number;
    /** Pieces gilded so far */
    done: number;
    onPress: () => void;
}

/** A verse's number in a ring with one piece for every time it is read; the pieces turn gold as it is recited. */
export const VerseRepeatRing: React.FC<VerseRepeatRingProps> = ({ number, chosen, current, plays, done, onPress }) => {
    const { theme } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const color = (index: number) => (index < done ? theme.accent : theme.accent + '40');

    return (
        <TouchableOpacity
            style={styles.ring}
            onPress={onPress}
            activeOpacity={0.6}
            accessibilityRole="button"
            accessibilityLabel={t('myVerses.repeat.verse', { verse: number })}
            accessibilityState={{ selected: chosen }}
        >
            {chosen && (
                <View style={StyleSheet.absoluteFill}>
                    <Svg width={RING_SIZE} height={RING_SIZE}>
                        {plays === 1
                            ? <Circle cx={CENTER} cy={CENTER} r={RADIUS} stroke={color(0)} strokeWidth={STROKE} fill="none" />
                            : Array.from({ length: plays }, (_, i) => (
                                <Path key={i} d={arc(i, plays)} stroke={color(i)} strokeWidth={STROKE} fill="none" />
                            ))}
                    </Svg>
                </View>
            )}
            <Text style={[styles.number, chosen && styles.numberChosen, current && styles.numberCurrent]}>{number}</Text>
        </TouchableOpacity>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    ring: {
        width: RING_SIZE,
        height: RING_SIZE,
        alignItems: 'center',
        justifyContent: 'center',
    },
    number: {
        fontSize: FONT_SIZES.medium,
        color: theme.textSecondary,
    },
    numberChosen: {
        color: theme.text,
        fontWeight: '600',
    },
    numberCurrent: {
        color: theme.accent,
    },
});
