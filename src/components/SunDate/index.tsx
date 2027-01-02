import React, { useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { webDateInputStyle } from '@/components/DateField';
import { CommonStyles, useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { formatPrayerDate } from '@/services/prayerTimes';
import { SPACING, TOUCH } from '@/theme';
import type { CalendarDay } from '@/utils/solar';

/** The solar formulas are good to the minute for about this long */
const YEARS = { first: 1950, last: 2100 };

const pad = (n: number, width = 2) => String(n).padStart(width, '0');
const isoDate = ({ year, month, day }: CalendarDay) => `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
const toDate = ({ year, month, day }: CalendarDay) => new Date(year, month - 1, day);
const fromDate = (date: Date): CalendarDay => ({ year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() });

interface SunDateProps {
    date: CalendarDay;
    onChange: (date: CalendarDay) => void;
    onStep: (days: 1 | -1) => void;
    /** Without the weekday */
    short: boolean;
}

/** A date with the days next to it */
export const SunDate: React.FC<SunDateProps> = ({ date, onChange, onStep, short }) => {
    const { theme, common, isDarkMode } = useTheme();
    const { t, i18n } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const [open, setOpen] = useState(false);
    const label = <Text style={styles.date}>{short ? toDate(date).toLocaleDateString(i18n.language, { day: 'numeric', month: 'long', year: 'numeric' }) : formatPrayerDate(toDate(date), i18n.language)}</Text>;
    const pick = (picked: CalendarDay) => {
        if (picked.year >= YEARS.first && picked.year <= YEARS.last) onChange(picked);
    };
    const arrow = (step: 1 | -1) => {
        const Icon = step > 0 ? ChevronRight : ChevronLeft;
        return (
            <TouchableOpacity style={styles.arrow} onPress={() => onStep(step)} accessibilityRole="button" accessibilityLabel={t(step > 0 ? 'sun.nextDay' : 'sun.previousDay')}>
                <Icon size={22} color={theme.iconPrimary} />
            </TouchableOpacity>
        );
    };
    return (
        <>
        <View style={common.rowGap}>
            {arrow(-1)}
            {Platform.OS === 'web' ? (
                <View style={styles.middle}>
                    {label}
                    <input
                        type="date"
                        aria-label={t('sun.pickDate')}
                        value={isoDate(date)}
                        min={`${YEARS.first}-01-01`}
                        max={`${YEARS.last}-12-31`}
                        onClick={event => event.currentTarget.showPicker?.()}
                        onChange={event => {
                            const [year, month, day] = event.target.value.split('-').map(Number);
                            if (year && month && day) pick({ year, month, day });
                        }}
                        style={webDateInputStyle}
                    />
                </View>
            ) : (
                <TouchableOpacity style={styles.middle} onPress={() => setOpen(current => !current)} accessibilityRole="button" accessibilityHint={t('sun.pickDate')}>
                    {label}
                </TouchableOpacity>
            )}
            {arrow(1)}
        </View>
            {open && (
                <DateTimePicker
                    value={toDate(date)}
                    mode="date"
                    display={Platform.OS === 'ios' ? 'inline' : 'default'}
                    themeVariant={isDarkMode ? 'dark' : 'light'}
                    minimumDate={new Date(YEARS.first, 0, 1)}
                    maximumDate={new Date(YEARS.last, 11, 31)}
                    onChange={(event, picked) => {
                        setOpen(false);
                        if (picked && event.type !== 'dismissed') pick(fromDate(picked));
                    }}
                />
            )}
        </>
    );
};

const createStyles = (_: unknown, common: CommonStyles) => StyleSheet.create({
    arrow: {
        width: TOUCH.min,
        height: TOUCH.min,
        alignItems: 'center',
        justifyContent: 'center',
    },
    middle: {
        flexShrink: 1,
        minHeight: TOUCH.min,
        justifyContent: 'center',
        paddingHorizontal: SPACING.xs,
    },
    date: {
        ...common.textStrong,
        textAlign: 'center',
    },
});
