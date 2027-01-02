import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { RuledChoiceStrip } from '@/components/RuledChoiceStrip';
import { CommonStyles, useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import type { PrayerMethodId, PrayerName } from '@/data/prayerMethods';
import { useScreenState } from '@/hooks/useScreenState';
import { PRAYER_KEYS, PrayerLocation } from '@/services/prayerTimes';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';
import { MethodOption, compareMethods, sortByTime, timeLine } from '@/utils/methodComparison';
import { zoneClock } from '@/utils/timeZones';
import { MethodDetails } from './MethodDetails';
import { SkyStrip } from './SkyStrip';

interface MethodComparisonProps {
    location: PrayerLocation;
    /** The place's date */
    day: Date;
    /** The method the place's times are by, which the others are measured against */
    used: PrayerMethodId;
    chosen: PrayerMethodId;
    /** null while it is being worked out which ones can be chosen */
    options: MethodOption[] | null;
    onChoose: (id: PrayerMethodId) => void;
    /** Width of the card */
    width: number;
}

/** From this width on a method is one line and the strips join into one sky */
const ONE_LINE_FROM = 600;
/** With larger text the names need a line of their own */
const LARGE_TEXT = 1.3;
const TICK_WIDTH = 56;
const COLUMNS = { name: 190, time: 56, difference: 96 };

/** One prayer's time by every method on a shared line over that hour's sky; a method opens in place with its rules */
export const MethodComparison: React.FC<MethodComparisonProps> = ({ location, day, used, chosen, options, onChoose, width }) => {
    const { common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { fontScale } = useWindowDimensions();
    const [prayer, setPrayer] = useScreenState<PrayerName>('prayer', 'imsak');
    const [open, setOpen] = useState<PrayerMethodId | null>(null);

    const largeText = fontScale > LARGE_TEXT;
    const oneLine = width >= ONE_LINE_FROM && !largeText;
    const lineWidth = width - 2 * SPACING.md - (oneLine ? COLUMNS.name + COLUMNS.time + COLUMNS.difference + 3 * SPACING.sm : 0);
    const tickWidth = TICK_WIDTH * Math.max(1, fontScale);

    const asrFactor = location.asrFactor ?? null;
    const methods = useMemo(
        () => compareMethods(location, { year: day.getFullYear(), month: day.getMonth() + 1, day: day.getDate() }, asrFactor),
        [location, day, asrFactor],
    );
    const maxTicks = Math.max(1, Math.floor(lineWidth / (tickWidth * 1.3)));
    const { sorted, line } = useMemo(() => ({
        sorted: sortByTime(methods, prayer, used),
        line: timeLine(location, methods.map(({ times }) => times[prayer]), maxTicks),
    }), [methods, prayer, used, location, maxTicks]);

    const usedTime = methods.find(({ id }) => id === used)?.times[prayer] ?? null;
    const place = (time: number | null) => (time === null || !line ? null : (time - line.from) / (line.to - line.from));
    const usedAt = place(usedTime);

    const difference = (id: PrayerMethodId, time: number | null) => {
        if (time === null) return t('prayerMethods.difference.none');
        if (id === used) return t('prayerMethods.difference.used');
        if (usedTime === null) return '';
        const minutes = (time - usedTime) / 60000;
        if (minutes === 0) return t('prayerMethods.difference.same');
        return t(minutes < 0 ? 'prayerMethods.difference.before' : 'prayerMethods.difference.after', { minutes: Math.abs(minutes) });
    };

    return (
        <>
            <View style={common.mbSm}>
                <RuledChoiceStrip
                    options={PRAYER_KEYS.map(key => ({ value: key, label: t(`prayerTimesScreen.prayers.${key}`) }))}
                    value={prayer}
                    onChange={setPrayer}
                    accessibilityLabel={t('prayerMethods.prayer')}
                />
            </View>
            <View style={common.groupCard}>
                {line && (
                    <View style={[styles.axis, oneLine && styles.axisOneLine]} aria-hidden>
                        <View style={styles.axisLine}>
                            {line.ticks
                                .map(tick => ({ tick, x: place(tick)! * lineWidth }))
                                .filter(({ x }) => x >= tickWidth / 2 && x <= lineWidth - tickWidth / 2)
                                .map(({ tick, x }) => (
                                    <Text key={tick} style={[styles.tick, { width: tickWidth, left: x - tickWidth / 2 }]} numberOfLines={1}>
                                        {zoneClock(location.zone, tick)}
                                    </Text>
                                ))}
                        </View>
                    </View>
                )}
                {sorted.map((method, index) => {
                    const { id, times } = method;
                    const time = times[prayer];
                    const isUsed = id === used;
                    const isOpen = open === id;
                    const name = t(`prayerMethods.names.${id}`);
                    const clock = time === null ? null : zoneClock(location.zone, time);
                    const apart = difference(id, time);
                    const option = options?.find(entry => entry.id === id);
                    const nameText = <Text style={[common.text, oneLine ? styles.nameOneLine : largeText ? styles.nameLarge : common.flex1, isUsed && styles.nameUsed]}>{name}</Text>;
                    const timeText = <Text style={[styles.time, oneLine && styles.timeOneLine, isUsed && styles.nameUsed]}>{clock ?? ''}</Text>;
                    const differenceText = <Text style={[styles.difference, oneLine && styles.differenceOneLine]}>{apart}</Text>;
                    const strip = line && (
                        <View style={oneLine ? styles.stripOneLine : styles.strip}>
                            <SkyStrip id={id} sky={line.sky} at={place(time)} usedAt={usedAt} />
                        </View>
                    );
                    return (
                        <View key={id} style={!oneLine && index > 0 && common.listRowDivider}>
                            <TouchableOpacity
                                style={[oneLine ? styles.rowOneLine : styles.row, isUsed && styles.rowUsed]}
                                onPress={() => setOpen(isOpen ? null : id)}
                                activeOpacity={0.7}
                                accessibilityRole="button"
                                accessibilityState={{ expanded: isOpen }}
                                aria-expanded={isOpen}
                                accessibilityLabel={[name, clock, apart].filter(Boolean).join(', ')}
                            >
                                {oneLine ? <>{nameText}{strip}{timeText}{differenceText}</> : (
                                    <>
                                        <View style={styles.head}>{nameText}{differenceText}{timeText}</View>
                                        {strip}
                                    </>
                                )}
                            </TouchableOpacity>
                            {isOpen && (
                                <MethodDetails
                                    place={location}
                                    method={method}
                                    asrFactor={asrFactor}
                                    problem={option?.problem ?? null}
                                    onChoose={option && !option.problem && id !== chosen ? () => onChoose(id) : undefined}
                                />
                            )}
                        </View>
                    );
                })}
            </View>
        </>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    axis: {
        paddingHorizontal: SPACING.md,
        paddingTop: SPACING.sm,
    },
    axisOneLine: {
        paddingLeft: SPACING.md + COLUMNS.name + SPACING.sm,
        paddingRight: SPACING.md + COLUMNS.time + COLUMNS.difference + 2 * SPACING.sm,
        paddingBottom: SPACING.xs,
    },
    // As high as a line of the labels, which are placed on it
    axisLine: {
        flexDirection: 'row',
        minHeight: 20,
    },
    tick: {
        ...common.smallText,
        position: 'absolute',
        textAlign: 'center',
        fontVariant: ['tabular-nums'],
    },
    row: {
        gap: SPACING.sm,
        paddingHorizontal: SPACING.md,
        paddingVertical: SPACING.sm + SPACING.xs,
    },
    rowOneLine: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        minHeight: 48,
        paddingHorizontal: SPACING.md,
    },
    rowUsed: {
        backgroundColor: theme.primary + '10',
    },
    head: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'baseline',
        gap: SPACING.sm,
    },
    nameOneLine: {
        width: COLUMNS.name,
    },
    nameLarge: {
        flexBasis: '100%',
    },
    nameUsed: {
        fontWeight: '600',
        color: theme.iconPrimary,
    },
    time: {
        ...common.textStrong,
        fontVariant: ['tabular-nums'],
    },
    timeOneLine: {
        width: COLUMNS.time,
        fontSize: FONT_SIZES.medium + 1,
        textAlign: 'right',
    },
    difference: {
        ...common.smallText,
        fontSize: 14,
    },
    differenceOneLine: {
        width: COLUMNS.difference,
    },
    strip: {
        height: 26,
        borderRadius: RADIUS.sm,
        overflow: 'hidden',
    },
    // No gap between the rows: the strips read as one sky with the dashed line through it
    stripOneLine: {
        flex: 1,
        alignSelf: 'stretch',
    },
});
