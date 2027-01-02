import React, { useMemo } from 'react';
import { GestureResponderEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { PRAYER_KEYS } from '@/services/prayerTimes';
import { FONT_SIZES, Theme } from '@/theme';
import type { SunDay } from '@/utils/sunDay';
import { SunScene, toInstant, toMinute } from '@/utils/sunScene';
import { zoneClock } from '@/utils/timeZones';
import { Driven } from './Driven';
import { GILDING, INK, PAPER, textOn } from './colors';
import type { SunClock } from './sunClock';

const HEIGHT = 30;
const LABEL_WIDTH = 48;

/** A click in the browser has no locationX */
const pressX = ({ nativeEvent }: GestureResponderEvent) => nativeEvent.locationX ?? (nativeEvent as unknown as MouseEvent).offsetX;

interface DayBandProps {
    clock: SunClock;
    day: SunDay;
    scene: SunScene;
    onSeek: (minute: number) => void;
}

/** The day's times side by side under the sun, each in its colour; close up, the margin between the sun's moment and the timetable's */
export const DayBand: React.FC<DayBandProps> = React.memo(({ clock, day, scene, onSeek }) => {
    const { theme } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { width } = scene.size;
    const { span, focus } = scene;

    const pieces = (from: number, to: number) => day.around.flatMap(({ name, at }, i) => {
        const next = day.around[i + 1]?.at;
        const [begins, ends] = [Math.max(from, toMinute(day, at)), Math.min(to, next === undefined ? to : toMinute(day, next))];
        if (ends <= begins) return [];
        const [a, b] = [begins, ends].map(minute => ((minute - from) / (to - from)) * width);
        return [{ name, key: at, left: day.facesSouth ? a : width - b, width: b - a, color: theme.prayerColors[PRAYER_KEYS.indexOf(name)] }];
    });
    const band = (from: number, to: number) => pieces(from, to).map(piece => {
        const label = t(`prayerTimesScreen.prayers.${piece.name}`);
        return (
            <View key={piece.key} style={[styles.piece, { left: piece.left, width: piece.width + 0.5, backgroundColor: piece.color }]}>
                {piece.width > label.length * 8 + 10 && (
                    <Text style={[styles.name, { color: textOn(piece.color) }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{label}</Text>
                )}
            </View>
        );
    });

    const hours = useMemo(() => {
        const step = width < 480 ? 4 : width < 800 ? 3 : 2;
        const first = (60 - Number(zoneClock(day.zone, day.start).slice(3))) % 60 - (day.start % 60000) / 60000;
        const found: { minute: number; label: string }[] = [];
        for (let minute = first; minute < span; minute += 60) {
            const label = zoneClock(day.zone, toInstant(day, minute));
            if (minute >= 0 && label.endsWith(':00') && Number(label.slice(0, 2)) % step === 0) found.push({ minute, label });
        }
        return found;
    }, [day, span, width]);
    const xOf = (minute: number, from: number, to: number) => {
        const share = (minute - from) / (to - from);
        return (day.facesSouth ? share : 1 - share) * width;
    };

    const seek = (event: GestureResponderEvent) => {
        const share = pressX(event) / width;
        const shown = day.facesSouth ? share : 1 - share;
        const close = focus && clock.get().zoom > 0.5;
        onSeek(close ? focus.from + shown * (focus.to - focus.from) : shown * span);
    };

    const margin = focus && focus.moment.margin !== 0 ? focus.moment : null;
    const ends = margin && focus && [margin.sunAt, margin.at].map(at => xOf(toMinute(day, at), focus.from, focus.to)).sort((a, b) => a - b);
    // The sun's moment to the minute, as far from the timetable's as the margin says
    const clocks = margin && [zoneClock(day.zone, margin.at - margin.margin * 60000), zoneClock(day.zone, margin.at)];
    if (clocks && margin && (margin.margin < 0) === day.facesSouth) clocks.reverse();

    return (
        <Pressable style={styles.band} onPress={seek} accessible={false} aria-hidden tabIndex={-1}>
            <View style={styles.pieces} pointerEvents="none">{band(0, span)}</View>
            <Driven clock={clock} only="day" style={styles.scale}>
                {hours.map(({ minute, label }) => {
                    const x = xOf(minute, 0, span);
                    return x > 18 && x < width - 18 && (
                        <Text key={minute} style={[styles.tick, { left: x - LABEL_WIDTH / 2 }]} maxFontSizeMultiplier={1.2}>{label}</Text>
                    );
                })}
            </Driven>
            {focus && (
                <Driven clock={clock} only="focus" style={StyleSheet.absoluteFill}>
                    <View style={styles.pieces}>
                        {band(focus.from, focus.to)}
                        {ends && margin && (
                            <View style={[styles.piece, styles.margin, { left: ends[0], width: ends[1] - ends[0] }]}>
                                {ends[1] - ends[0] > 24 && (
                                    <Text style={[styles.name, styles.marginText]} numberOfLines={1} maxFontSizeMultiplier={1.1}>
                                        {t('sun.minutes', { minutes: Math.abs(margin.margin) })}
                                    </Text>
                                )}
                            </View>
                        )}
                    </View>
                    <View style={styles.scale}>
                        {ends && clocks ? (
                            <>
                                <Text style={[styles.tick, styles.tickLeft, { left: ends[0] - LABEL_WIDTH + 2 }]} maxFontSizeMultiplier={1.2}>{clocks[0]}</Text>
                                <Text style={[styles.tick, styles.tickRight, { left: ends[1] - 2 }]} maxFontSizeMultiplier={1.2}>{clocks[1]}</Text>
                            </>
                        ) : (
                            <Text style={[styles.tick, { left: xOf(toMinute(day, focus.moment.at), focus.from, focus.to) - LABEL_WIDTH / 2 }]} maxFontSizeMultiplier={1.2}>
                                {zoneClock(day.zone, focus.moment.at)}
                            </Text>
                        )}
                    </View>
                </Driven>
            )}
            <Driven clock={clock} x={scene.tracks.x} style={styles.needle} />
        </Pressable>
    );
});
DayBand.displayName = 'DayBand';

const createStyles = (theme: Theme) => StyleSheet.create({
    band: {
        height: HEIGHT + 24,
        overflow: 'hidden',
    },
    pieces: {
        height: HEIGHT,
        overflow: 'hidden',
    },
    piece: {
        position: 'absolute',
        top: 0,
        bottom: 0,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    name: {
        fontSize: FONT_SIZES.small,
        fontWeight: '600',
    },
    margin: {
        backgroundColor: GILDING,
    },
    marginText: {
        color: INK,
    },
    scale: {
        position: 'absolute',
        top: HEIGHT + 3,
        left: 0,
        right: 0,
        height: 20,
        backgroundColor: theme.background,
    },
    tick: {
        position: 'absolute',
        width: LABEL_WIDTH,
        textAlign: 'center',
        fontSize: FONT_SIZES.small,
        fontVariant: ['tabular-nums'],
        color: theme.textSecondary,
    },
    tickLeft: {
        textAlign: 'right',
    },
    tickRight: {
        textAlign: 'left',
    },
    needle: {
        position: 'absolute',
        left: -2.5,
        top: 0,
        width: 5,
        height: HEIGHT,
        backgroundColor: PAPER,
        borderWidth: 1,
        borderColor: INK,
    },
});
