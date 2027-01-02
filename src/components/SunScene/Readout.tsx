import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { PrayerMethodId, PrayerName } from '@/data/prayerMethods';
import { useTheme } from '@/contexts/ThemeContext';
import { SPACING } from '@/theme';
import { PrayerRule } from '@/utils/methodComparison';
import { describeRule } from '@/utils/prayerRuleText';
import { sunAltitude } from '@/utils/sky';
import { SunDay, marginAt, runningAt } from '@/utils/sunDay';
import { toInstant, toMinute } from '@/utils/sunScene';
import { zoneClock, zoneDay } from '@/utils/timeZones';
import { onSky } from './colors';
import type { SunClock } from './sunClock';

/** The clock is large already */
const LARGEST_CLOCK = 1.2;
const CLOCK_SIZE = 54;
const LARGE_CLOCK_SIZE = 76;
/** Fine enough for the seconds of a margin that begin with the sun */
const STEP_MS = 10_000;
/** Side by side takes this much width */
const ROW_WIDTH = 600;

export interface ReadoutShape {
    /** The words beside the clock instead of under it */
    row: boolean;
    clockSize: number;
    height: number;
}

export const readoutShape = (width: number, sceneHeight: number, fontScale: number): ReadoutShape => {
    const row = width >= ROW_WIDTH;
    const clockSize = row && sceneHeight >= 400 ? LARGE_CLOCK_SIZE : CLOCK_SIZE;
    const clock = clockSize * 1.1 * Math.min(fontScale, LARGEST_CLOCK);
    const words = 31 * fontScale + 21 * fontScale * (!row && (fontScale > 1.15 || width < 340) ? 2 : 1);
    return { row, clockSize, height: SPACING.sm + (row ? Math.max(clock, words) : clock + words) };
};

/** What the clock, the name and the sentence say at a minute, as one text that changes only when they do */
export const sunWords = (day: SunDay, method: PrayerMethodId, minute: number) => {
    // A hair more, so that a time landed on counts as reached
    const ms = toInstant(day, minute + 0.001);
    const running = runningAt(day, ms);
    const passing = marginAt(day, ms);
    const own = zoneDay(day.zone, ms);
    return {
        clock: zoneClock(day.zone, ms),
        otherDate: own.day !== day.date.day ? own : null,
        running,
        passing,
        rule: day.moments.find(({ name }) => name === running)?.rule ?? null,
        altitude: sunAltitude(day.lat, day.lng, ms),
        method,
    };
};

type Words = ReturnType<typeof sunWords>;

export const useSentence = () => {
    const { t, i18n } = useTranslation();
    return ({ running, passing, rule, method }: Words) => {
        if (passing) {
            const { moment, side, minutes } = passing;
            const angle = moment.rule.kind === 'sunBelow' ? moment.rule.angle.toLocaleString(i18n.language) : undefined;
            const shape = moment.rule.kind === 'shadowTwice' ? 'ikindiTwice' : moment.name;
            return t(`sun.${side}.${shape}`, { minutes, angle });
        }
        return running && rule ? describeRule(t, i18n.language, method, running as PrayerName, rule as PrayerRule) : '';
    };
};

interface ReadoutProps {
    clock: SunClock;
    day: SunDay;
    method: PrayerMethodId;
    shape: ReadoutShape;
}

/** The time on the place's clock, the prayer time running then and what brought it */
export const Readout: React.FC<ReadoutProps> = ({ clock, day, method, shape: { row, clockSize } }) => {
    const { t, i18n } = useTranslation();
    const { common } = useTheme();
    const sentence = useSentence();
    const [minute, setMinute] = useState(() => clock.get().minute);
    useEffect(() => {
        // In steps of the clock on the wall, a hair early so that a time landed on counts as reached
        const follow = () => setMinute(toMinute(day, Math.floor((toInstant(day, clock.get().minute) + 60) / STEP_MS) * STEP_MS));
        follow();
        return clock.subscribe(follow);
    }, [clock, day]);

    const words = sunWords(day, method, minute);
    const color = onSky(words.altitude);
    return (
        <View style={[styles.readout, row && styles.row]} pointerEvents="none">
            <View style={styles.clockRow}>
                <Text style={[styles.clock, color, { fontSize: clockSize, lineHeight: clockSize * 1.1 }]} maxFontSizeMultiplier={LARGEST_CLOCK}>{words.clock}</Text>
                {words.otherDate && (
                    <Text style={[styles.date, color]} maxFontSizeMultiplier={LARGEST_CLOCK}>
                        {new Date(words.otherDate.year, words.otherDate.month - 1, words.otherDate.day).toLocaleDateString(i18n.language, { day: 'numeric', month: 'long' })}
                    </Text>
                )}
            </View>
            <View style={row && common.flex1}>
                <Text style={[styles.name, color]}>{words.running ? t(`prayerTimesScreen.prayers.${words.running}`) : ' '}</Text>
                <Text style={[styles.sentence, color]}>{sentence(words)}</Text>
            </View>
        </View>
    );
};

const styles = StyleSheet.create({
    readout: {
        position: 'absolute',
        top: SPACING.sm,
        left: SPACING.md,
        right: SPACING.md,
    },
    row: {
        left: SPACING.lg,
        right: SPACING.lg,
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.lg,
    },
    clockRow: {
        flexDirection: 'row',
        alignItems: 'baseline',
        gap: SPACING.sm,
    },
    clock: {
        fontFamily: 'Lora_600SemiBold',
        letterSpacing: -2,
        marginLeft: -3,
        fontVariant: ['tabular-nums', 'lining-nums'],
    },
    date: {
        fontSize: 15,
        fontWeight: '600',
    },
    name: {
        fontFamily: 'Lora_600SemiBold',
        fontSize: 24,
        lineHeight: 31,
    },
    sentence: {
        fontSize: 15,
        lineHeight: 21,
    },
});
