import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';
import { DARK_COLORS } from '@/theme';
import { RubElHizb } from '../RubElHizb';

interface FastMonthStarsProps {
    /** Each day of the month in order: whether it was fasted */
    days: boolean[];
    /** The card's unit */
    u: number;
}

const GOLD = DARK_COLORS.accent;
/** A row for each ten-day part of the month */
const PER_ROW = 10;

/** A month's fasts on a share card: every fasted day is a gilded star with its number, like the mushaf's verse ends */
export const FastMonthStars: React.FC<FastMonthStarsProps> = ({ days, u }) => {
    const cell = 35 * u;
    return (
        <View style={[styles.grid, { width: cell * PER_ROW, marginBottom: 10 * u }]}>
            {days.map((fasted, i) => (
                <View key={i} style={[styles.day, { width: cell, height: cell }]}>
                    {fasted && (
                        <View style={StyleSheet.absoluteFill}>
                            <RubElHizb size={cell} color={GOLD} fill={GOLD} />
                        </View>
                    )}
                    <Text
                        allowFontScaling={false}
                        style={[styles.number, { fontSize: cell * 0.36, lineHeight: cell * 0.5 }, fasted && styles.numberFasted]}
                    >
                        {i + 1}
                    </Text>
                </View>
            ))}
        </View>
    );
};

const styles = StyleSheet.create({
    grid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
    },
    day: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    number: {
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        textAlign: 'center',
        color: DARK_COLORS.featuredText,
        opacity: 0.55,
    },
    numberFasted: {
        color: DARK_COLORS.background,
        opacity: 1,
    },
});
