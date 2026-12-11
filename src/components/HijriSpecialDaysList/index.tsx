import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useThemedStyles } from '@/contexts/ThemeContext';
import type { CommonStyles } from '@/contexts/ThemeContext';
import { Theme, SPACING, FONT_SIZES, LINE_HEIGHTS } from '@/theme';
import { TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';
import { specialDaysOfYear } from '@/utils/hijriCalendar';
import { dateLocale, daysBetween } from '@/utils/hijriFormat';

interface HijriSpecialDaysListProps {
    year: number;
    /** Changes when Diyanet's month starts are learned, so the dates follow them */
    calendarVersion: number;
    today: Date;
    onSelect: (month: number, day: number) => void;
}

/** Kandils, bayrams and other blessed days of a Hijri year; past ones faded, upcoming ones with a countdown */
export const HijriSpecialDaysList: React.FC<HijriSpecialDaysListProps> = ({ year, calendarVersion, today, onSelect }) => {
    const { t, i18n } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const locale = dateLocale(i18n.language);
    const days = useMemo(() => specialDaysOfYear(year),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [year, calendarVersion]);
    const months = t('hijriCalendar.months', { returnObjects: true }) as string[];
    const nextIndex = days.findIndex(({ def, date, startDate }) => daysBetween(today, def.night ? startDate : date) >= 0);

    return (
        <View style={styles.card}>
            <Text style={styles.heading}>{t('hijriCalendar.specialDaysOfYear', { year })}</Text>
            {days.map(({ def, month, day, date, startDate }, index) => {
                // A night counts from its evening, as on the ring
                const left = daysBetween(today, def.night ? startDate : date);
                const past = left < 0;
                // The next one coming is the only row that stands out
                const next = index === nextIndex;
                return (
                    <TouchableOpacity
                        key={def.id}
                        style={[styles.row, index === days.length - 1 && styles.rowLast]}
                        onPress={() => onSelect(month, day)}
                        accessibilityRole="button"
                    >
                        <View style={styles.dateCol}>
                            <Text style={[styles.day, next && styles.dayNext, past && styles.dayPast]}>{day}</Text>
                            <Text style={styles.month} numberOfLines={1}>{months[month - 1]}</Text>
                        </View>
                        <View style={styles.body}>
                            <Text style={[styles.name, past && styles.namePast]}>{t(`specialDays.names.${def.id}`)}</Text>
                            <Text style={styles.greg}>
                                {date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                            </Text>
                        </View>
                        {left >= 0 && (
                            <Text style={[styles.countdown, next && styles.countdownNext]}>
                                {left === 0 ? t('hijriCalendar.today') : t('hijriCalendar.daysLeft', { count: left })}
                            </Text>
                        )}
                    </TouchableOpacity>
                );
            })}
        </View>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    card: { ...common.card, marginBottom: 0, paddingVertical: SPACING.sm },
    heading: {
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        fontSize: FONT_SIZES.large,
        color: theme.text,
        paddingVertical: SPACING.sm,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.md,
        paddingVertical: SPACING.sm,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: theme.border,
    },
    rowLast: { borderBottomWidth: 0 },
    // Past days stay readable: secondary text and a half-tone numeral instead of fading the whole row
    dayPast: { color: theme.accent + '80' },
    namePast: { color: theme.textSecondary },
    dateCol: { width: 64, alignItems: 'center' },
    day: {
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        fontSize: FONT_SIZES.large,
        lineHeight: LINE_HEIGHTS.large,
        color: theme.text,
    },
    dayNext: { color: theme.accent },
    month: { fontSize: FONT_SIZES.small, color: theme.textSecondary },
    body: { flex: 1 },
    name: { fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD, fontSize: FONT_SIZES.medium, color: theme.text },
    greg: { fontSize: FONT_SIZES.small, color: theme.textSecondary, marginTop: 1 },
    countdown: { fontSize: FONT_SIZES.small, color: theme.textSecondary },
    countdownNext: { fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD, color: theme.accent },
});
