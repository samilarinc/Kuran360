import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Moon, Send } from 'lucide-react-native';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { useSettings } from '@/contexts/SettingsContext';
import { fetchPrayerTimes, findPrayerDay, findPrayerLocation, formatCountdown } from '@/services/prayerTimes';
import { seasonFor } from '@/services/threeMonths';
import { monthStartsVersion } from '@/utils/hijriCalendar';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';
import { screenLinkProps } from '@/navigation/webLinks';
import type { PrayerTime } from '@/types';

interface ThreeMonthsCardProps {
    onPress: () => void;
    /** Opens the night's page, where its greeting card is made and sent */
    onSendCard: (kandilId: string) => void;
}

const at = (day: Date, hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m, 0, 0);
};

/** In Ramazan: what comes next, iftar or sahur (imsak), and when */
const fastCountdown = (times: PrayerTime[], now: Date) => {
    const today = findPrayerDay(times, now);
    if (!today) return null;
    const imsak = at(now, today.imsak);
    const iftar = at(now, today.aksam);
    if (now < imsak) return { kind: 'sahur' as const, ms: imsak.getTime() - now.getTime() };
    if (now < iftar) return { kind: 'iftar' as const, ms: iftar.getTime() - now.getTime() };
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const next = findPrayerDay(times, tomorrow);
    return next ? { kind: 'sahur' as const, ms: at(tomorrow, next.imsak).getTime() - now.getTime() } : null;
};

/**
 * The main menu's card for the three holy months: shown from a couple of weeks before Recep through Ramazan Bayramı.
 * It says where in the season today is and what comes next; in Ramazan the time to iftar or sahur leads.
 */
export const ThreeMonthsCard: React.FC<ThreeMonthsCardProps> = ({ onPress, onSendCard }) => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { settings } = useSettings();
    const [now, setNow] = useState(() => new Date());
    const [times, setTimes] = useState<PrayerTime[] | null>(null);

    const dayKey = now.toDateString();
    // Also again when the prayer data teaches the calendar a different month start
    const monthStarts = monthStartsVersion();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const season = useMemo(() => seasonFor(now), [dayKey, monthStarts]);
    const ramadan = season?.phase === 'season' && season.month === 9;

    // The countdown ticks each second in Ramazan; otherwise the day is all the card needs
    useEffect(() => {
        const id = setInterval(() => setNow(new Date()), ramadan ? 1000 : 60_000);
        return () => clearInterval(id);
    }, [ramadan]);

    const locationId = settings.prayerLocation?.id;
    useEffect(() => {
        if (!ramadan) return;
        let alive = true;
        fetchPrayerTimes(findPrayerLocation(locationId)).then(list => { if (alive) setTimes(list); }).catch(() => { });
        return () => { alive = false; };
    }, [ramadan, locationId]);

    if (!season) return null;

    const months = t('hijriCalendar.months', { returnObjects: true }) as string[];
    const kandilName = (id: string) => t(`specialDays.names.${id}`);
    let line: string;
    if (season.phase === 'soon') {
        line = season.daysToStart <= 1 ? t('threeMonths.startsTomorrow') : t('threeMonths.startsIn', { count: season.daysToStart });
    } else if (season.phase === 'bayram') {
        line = t('specialDays.texts.fitr');
    } else {
        line = t('threeMonths.monthDay', { month: months[season.month - 1], day: season.day });
    }
    const next = season.next;
    const nextLine = !next ? null
        : next.daysAway === 0 ? t('threeMonths.tonight', { name: kandilName(next.id) })
            : next.daysAway === 1 ? t('threeMonths.tomorrowNight', { name: kandilName(next.id) })
                : t('threeMonths.nextIn', { name: kandilName(next.id), count: next.daysAway });
    const fast = ramadan && times ? fastCountdown(times, now) : null;

    return (
        <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.85} accessibilityRole="button" {...screenLinkProps}>
            <View style={styles.icon}>
                <Moon size={20} color={theme.featuredIcon} fill={theme.featuredIcon} />
            </View>
            <View style={styles.body}>
                <Text style={styles.title}>{t('threeMonths.title')}</Text>
                <Text style={styles.line}>{line}</Text>
                {nextLine && !fast && <Text style={[styles.next, next?.daysAway === 0 && styles.nextTonight]}>{nextLine}</Text>}
                {next?.daysAway === 0 && (
                    <TouchableOpacity
                        style={[common.actionButton, styles.sendCard]}
                        onPress={() => onSendCard(next.id)}
                        activeOpacity={0.7}
                        accessibilityRole="button"
                    >
                        <Send size={14} color={theme.iconPrimary} />
                        <Text style={common.actionButtonText}>{t('threeMonths.sendCard')}</Text>
                    </TouchableOpacity>
                )}
            </View>
            {fast ? (
                <View style={styles.fast}>
                    <Text style={styles.fastLabel}>{t(fast.kind === 'iftar' ? 'threeMonths.toIftar' : 'threeMonths.toSahur')}</Text>
                    <Text style={styles.fastTime}>{formatCountdown(fast.ms)}</Text>
                </View>
            ) : (
                <ChevronRight size={20} color={theme.textSecondary} />
            )}
        </TouchableOpacity>
    );
};

const createStyles = (theme: Theme, _common: CommonStyles) => StyleSheet.create({
    // Quieter than the green surah card above it: paper with a gilded edge, the moon carrying the color
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.md,
        padding: SPACING.md,
        marginBottom: SPACING.lg,
        borderRadius: RADIUS.lg,
        backgroundColor: theme.cardBackground,
        borderWidth: 1,
        borderColor: theme.featuredIcon + '80',
    },
    icon: {
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.featured,
    },
    body: {
        flex: 1,
        gap: 2,
    },
    title: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '700',
        color: theme.text,
    },
    line: {
        fontSize: FONT_SIZES.small + 1,
        color: theme.textSecondary,
    },
    next: {
        fontSize: FONT_SIZES.small + 1,
        fontWeight: '600',
        color: theme.accent,
    },
    sendCard: {
        alignSelf: 'flex-start',
        minWidth: 0,
        marginTop: SPACING.xs,
    },
    nextTonight: {
        color: theme.iconPrimary,
    },
    fast: {
        alignItems: 'flex-end',
    },
    fastLabel: {
        fontSize: FONT_SIZES.small,
        color: theme.textSecondary,
    },
    fastTime: {
        fontSize: FONT_SIZES.large,
        fontWeight: '700',
        fontVariant: ['tabular-nums'],
        color: theme.text,
    },
});
