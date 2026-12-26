import React, { useEffect, useMemo, useState } from 'react';
import { AppState, View, Text, TouchableOpacity } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { BellRing, BookOpen, Check, ChevronRight, Coins, Headphones, Share2, X } from 'lucide-react-native';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { AppHeader } from '@/components/AppHeader';
import { SettingItem } from '@/components/SettingItem';
import { CardShareSheet } from '@/components/CardShareSheet';
import { FastMonthStars } from '@/components/FastMonthStars';
import { getJuzStartPage, TOTAL_JUZ, TOTAL_MUSHAF_PAGES } from '@/data/pageMapping';
import { useGlobalAudio } from '@/contexts/AudioContext';
import {
    createPersonalHatim, deletePersonalHatim, personalHatimNextPage, usePersonalHatims,
} from '@/services/personalHatim';
import {
    countFasts, dateKey, dayDiff, FastMark, loadThreeMonths, monthDays, nextFastMark, planDeadline, planProgress, PlanTarget,
    seasonFor, SEASON_MONTHS, SeasonMonth, ThreeMonthsState, withFastMark,
} from '@/services/threeMonths';
import { changeFastLog, importFastAnswers, subscribeFastLog, toggleFastDay } from '@/services/fastLog';
import { screenLinkProps } from '@/navigation/webLinks';
import { createStyles } from './ThreeMonthsScreen.styles';

/** The season's months in Arabic, set in gold on the hero */
const ARABIC_MONTHS: Record<SeasonMonth, string> = { 7: 'رَجَب', 8: 'شَعْبَان', 9: 'رَمَضَان' };

interface ThreeMonthsScreenProps {
    navigation: any;
}

/** The three holy months: their kandil nights, a reading plan to finish the Quran by Kadir Gecesi, and the fasts */
export const ThreeMonthsScreen: React.FC<ThreeMonthsScreenProps> = ({ navigation }) => {
    const { t, i18n } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const personalHatims = usePersonalHatims();
    const { playPage } = useGlobalAudio();
    const locale = i18n.language === 'en' ? 'en-US' : 'tr-TR';

    // Taken again on return to the screen or the app, so a screen left open past midnight (sahur) moves to the new day
    const [today, setToday] = useState(() => new Date());
    useEffect(() => {
        const renew = () => setToday(current => (current.toDateString() === new Date().toDateString() ? current : new Date()));
        const appState = AppState.addEventListener('change', next => { if (next === 'active') renew(); });
        const unfocus = navigation.addListener?.('focus', renew);
        return () => {
            appState.remove();
            unfocus?.();
        };
    }, [navigation]);
    // A screen kept open and awake (no focus or app state change) still moves on at midnight
    const todayKey = today.toDateString();
    useEffect(() => {
        const next = new Date();
        const untilMidnight = new Date(next.getFullYear(), next.getMonth(), next.getDate() + 1).getTime() - next.getTime();
        const timer = setTimeout(() => setToday(new Date()), untilMidnight + 1000);
        return () => clearTimeout(timer);
    }, [todayKey]);
    // Out of season the screen still shows the coming one, so it opens from a shortcut or link any time
    const season = useMemo(() => seasonFor(today), [today]);
    const [state, setState] = useState<ThreeMonthsState | null>(null);
    // Before the season Recep is ahead; on bayram the Ramazan just ended is the month to look back on
    const currentMonth: SeasonMonth = !season ? 7 : season.phase === 'season' ? (season.month as SeasonMonth) : season.phase === 'bayram' ? 9 : 7;
    const [month, setMonth] = useState<SeasonMonth>(currentMonth);
    const [sharingFasts, setSharingFasts] = useState(false);
    const [planTarget, setPlanTarget] = useState<PlanTarget>('qadr');

    // The fasting log is shared: the daily question (main menu, iftar notification) writes to it as well
    useEffect(() => {
        // Answers given on the iftar notification first join the log
        const load = () => { void importFastAnswers().catch(() => { }).then(loadThreeMonths).then(setState); };
        load();
        const unsubscribe = subscribeFastLog(setState);
        const unfocus = navigation.addListener?.('focus', load);
        return () => {
            unsubscribe();
            unfocus?.();
        };
    }, [navigation]);

    // Changes go through the log's queue, which reads the stored copy: the account sync may have changed it
    const update = (change: (current: ThreeMonthsState) => ThreeMonthsState) => {
        setState(current => current && change(current));
        changeFastLog(change).then(setState).catch(() => { });
    };

    const months = t('hijriCalendar.months', { returnObjects: true }) as string[];
    const kandilName = (id: string) => t(`specialDays.names.${id}`);
    const formatDay = (d: Date) => d.toLocaleDateString(locale, { day: 'numeric', month: 'long', weekday: 'long' });

    if (!season) {
        return (
            <SafeAreaView edges={['left', 'right']} style={common.container}>
                <AppHeader title={t('threeMonths.title')} showBackButton onBackPress={() => navigation.goBack()} />
                <View style={styles.content}>
                    <Text style={styles.offSeason}>{t('threeMonths.offSeason')}</Text>
                </View>
            </SafeAreaView>
        );
    }

    // The plan reads in a personal hatim, which the Hatim screen lists too
    const linkedPlan = state?.plans[season.hijriYear];
    const planHatim = personalHatims.find(h => h.id === linkedPlan?.hatimId);
    const plan = planHatim ? linkedPlan : undefined;
    const currentPage = planHatim?.read ?? 0;
    const activeDeadline = plan ? planDeadline(season, plan.target) : undefined;
    const progress = plan && activeDeadline ? planProgress(plan, currentPage, activeDeadline, today) : null;
    // Choosing a plan: the deadline picked, and the pages a day it asks for from today
    // A deadline is open through its own day
    const isOpen = (deadline?: Date) => !!deadline && dayDiff(today, deadline) >= 0;
    const effectiveTarget: PlanTarget = planTarget === 'qadr' && !isOpen(planDeadline(season, 'qadr')) ? 'ramadanEnd' : planTarget;
    const chosenDeadline = planDeadline(season, effectiveTarget);
    const chosenDays = chosenDeadline ? dayDiff(today, chosenDeadline) + 1 : 0;
    const planOpen = isOpen(planDeadline(season, 'ramadanEnd'));
    const targetName = (target: PlanTarget = 'qadr') =>
        t(target === 'qadr' ? 'specialDays.names.qadr' : 'threeMonths.ramadanEnd');
    const shortDate = (d: Date) => d.toLocaleDateString(locale, { day: 'numeric', month: 'long' });

    const days = monthDays(season.hijriYear, month);
    const fasts = state?.fasts ?? {};
    const fasted = countFasts(fasts, days);
    const missed = countFasts(fasts, days, 'missed');

    const toggleFast = (day: Date) => {
        if (!state) return;
        const ramadan = month === 9;
        const key = dateKey(day);
        setState(current => current && withFastMark(current, key, nextFastMark(current.fasts[key], ramadan)).state);
        toggleFastDay(day, ramadan).then(setState).catch(() => { });
    };

    const startPlan = async () => {
        if (!state || !chosenDeadline || chosenDays <= 0) return;
        const hatim = await createPersonalHatim(t(`threeMonths.planHatim.${effectiveTarget}`), chosenDeadline, today);
        update(current => ({ ...current, plans: { ...current.plans, [season.hijriYear]: { startedAt: dateKey(today), target: effectiveTarget, hatimId: hatim.id } } }));
    };
    const endPlan = () => {
        if (!state) return;
        update(current => {
            const plans = { ...current.plans };
            delete plans[season.hijriYear];
            return { ...current, plans };
        });
        if (planHatim) void deletePersonalHatim(planHatim.id);
    };

    const headline = season.phase === 'soon'
        ? season.daysToStart <= 1 ? t('threeMonths.startsTomorrow') : t('threeMonths.startsIn', { count: season.daysToStart })
        : season.phase === 'bayram'
            ? t('specialDays.texts.fitr')
            : t('threeMonths.monthDay', { month: months[season.month - 1], day: season.day });

    // Places a day on the path: its month and how far into it (0 = the month's first day begins)
    const monthLengths = SEASON_MONTHS.map(m => monthDays(season.hijriYear, m).length);
    const placeOnPath = (offset: number) => {
        let rest = Math.max(0, offset);
        for (let mi = 0; mi < SEASON_MONTHS.length; mi++) {
            if (rest < monthLengths[mi] || mi === SEASON_MONTHS.length - 1) {
                return { month: SEASON_MONTHS[mi], frac: Math.min(1, rest / monthLengths[mi]) };
            }
            rest -= monthLengths[mi];
        }
        return { month: 9 as SeasonMonth, frac: 1 };
    };
    // A night begins as its calendar day begins, so a station sits at the start of that day
    const stations = season.kandils.map(k => ({ id: k.id, past: k.daysAway < 0, ...placeOnPath(dayDiff(season.recepStart, k.date)) }));
    // Today sits mid-day; before Recep and on bayram it is off the path
    const todayAt = season.phase === 'season' ? placeOnPath(dayDiff(season.recepStart, today) + 0.5) : null;
    const kandilDays = new Set(season.kandils.map(k => dateKey(k.date)));

    // The days of the month in week rows: blanks before day 1 so weekdays line up (Monday first)
    const lead = (days[0].getDay() + 6) % 7;
    const weekdays = Array.from({ length: 7 }, (_, i) =>
        new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: 'narrow' }));

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('threeMonths.title')}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />
            <ScrollView contentContainerStyle={styles.content}>
                {/* The season as a path: three months on one line, the kandil nights as stations on it, today marked */}
                <View style={styles.hero}>
                    <View style={styles.heroHead}>
                        <View style={common.flex1}>
                            <Text style={styles.heroTitle}>{headline}</Text>
                            <Text style={styles.heroSpan}>{t('threeMonths.span', {
                                from: season.recepStart.toLocaleDateString(locale, { day: 'numeric', month: 'long' }),
                                to: season.fitr.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }),
                            })}</Text>
                        </View>
                        {season.phase !== 'bayram' && <Text style={styles.heroArabic}>{ARABIC_MONTHS[currentMonth]}</Text>}
                    </View>
                    <View style={styles.path} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                        {SEASON_MONTHS.map((m, mi) => {
                            const len = monthLengths[mi];
                            const fill = todayAt ? (m < todayAt.month ? 1 : m === todayAt.month ? todayAt.frac : 0) : season.phase === 'bayram' ? 1 : 0;
                            const here = season.phase === 'season' && m === season.month;
                            return (
                                <View key={m} style={[styles.pathMonth, { flex: len }]}>
                                    <View style={styles.pathLine}>
                                        <View style={[styles.pathFill, { width: `${fill * 100}%` }]} />
                                        {stations.filter(s => s.month === m).map(s => (
                                            <View
                                                key={s.id}
                                                style={[common.diamondMark, styles.station, s.past ? styles.stationPast : styles.stationAhead, { left: `${s.frac * 100}%` }]}
                                            />
                                        ))}
                                        {todayAt && todayAt.month === m && <View style={[styles.pathToday, { left: `${todayAt.frac * 100}%` }]} />}
                                    </View>
                                    <Text style={[styles.pathLabel, here && styles.pathLabelHere]} numberOfLines={1}>{months[m - 1]}</Text>
                                </View>
                            );
                        })}
                    </View>
                </View>

                {/* The kandil nights, each opening its own page; the diamond is the same station as on the path */}
                <Text style={common.groupLabel}>{t('threeMonths.kandils')}</Text>
                <View style={[common.groupCard, common.mbLg]}>
                    {season.kandils.map((k, i) => {
                        const past = k.daysAway < 0;
                        const when = k.daysAway === 0 ? t('threeMonths.tonightShort')
                            : k.daysAway === 1 ? t('threeMonths.tomorrowNightShort')
                                : past ? null : t('threeMonths.daysAway', { count: k.daysAway });
                        return (
                            <TouchableOpacity
                                key={k.id}
                                style={[common.listRow, i > 0 && common.listRowDivider]}
                                onPress={() => navigation.navigate('Kandil', { kandilId: k.id })} {...screenLinkProps}
                                accessibilityRole="button"
                            >
                                <View style={[common.diamondMark, styles.rowStation, past ? styles.rowStationPast : k.daysAway === 0 ? styles.rowStationTonight : styles.rowStationAhead]} />
                                <View style={styles.rowBody}>
                                    <Text style={[styles.kandilName, past && styles.past]}>{kandilName(k.id)}</Text>
                                    <Text style={styles.meta}>{t('threeMonths.evening', { date: formatDay(k.startDate) })}</Text>
                                </View>
                                {when && <Text style={[styles.when, k.daysAway === 0 && styles.whenTonight]}>{when}</Text>}
                                <ChevronRight size={18} color={theme.textSecondary} />
                            </TouchableOpacity>
                        );
                    })}
                </View>

                {/* Mukabele: in Ramazan the day's juz, read or listened to (the 1st day is the 1st juz) */}
                {season.phase === 'season' && season.month === 9 && (() => {
                    const juz = Math.min(season.day, TOTAL_JUZ);
                    const page = getJuzStartPage(juz);
                    return (
                        <>
                            <Text style={common.groupLabel}>{t('threeMonths.mukabeleTitle')}</Text>
                            <View style={[styles.panel, common.mbMd]}>
                                <Text style={styles.panelText}>{t('threeMonths.mukabeleToday', { juz })}</Text>
                                <View style={common.actionButtonRow}>
                                    <TouchableOpacity style={common.actionButton} onPress={() => navigation.navigate('QuranPage', { pageNumber: page })} {...screenLinkProps} accessibilityRole="button">
                                        <BookOpen size={14} color={theme.iconPrimary} />
                                        <Text style={common.actionButtonText}>{t('threeMonths.mukabeleRead')}</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={common.actionButton}
                                        onPress={() => { navigation.navigate('QuranPage', { pageNumber: page }); void playPage(page); }}
                                        accessibilityRole="button"
                                    >
                                        <Headphones size={14} color={theme.iconPrimary} />
                                        <Text style={common.actionButtonText}>{t('threeMonths.mukabeleListen')}</Text>
                                    </TouchableOpacity>
                                </View>
                            </View>
                        </>
                    );
                })()}

                {/* Reading plan: the whole Quran by the Kadir night or by the end of Ramazan */}
                {(planOpen || progress) && (
                    <>
                        <Text style={common.groupLabel}>{t('threeMonths.planTitle')}</Text>
                        <View style={[styles.panel, common.mbLg]}>
                            {!progress ? (
                                <>
                                    <View style={common.segmented} accessibilityRole="radiogroup">
                                        {(['qadr', 'ramadanEnd'] as PlanTarget[]).map(target => {
                                            const selected = target === effectiveTarget;
                                            const open = isOpen(planDeadline(season, target));
                                            return (
                                                <TouchableOpacity
                                                    key={target}
                                                    style={[common.segment, selected && common.segmentActive, !open && common.disabled]}
                                                    onPress={() => setPlanTarget(target)}
                                                    disabled={!open}
                                                    accessibilityRole="radio"
                                                    accessibilityState={{ selected, disabled: !open }}
                                                >
                                                    <Text style={[common.segmentText, selected && common.segmentTextActive]}>{targetName(target)}</Text>
                                                    {selected && <View style={common.segmentGilding} />}
                                                </TouchableOpacity>
                                            );
                                        })}
                                    </View>
                                    {chosenDeadline && chosenDays > 0 && (
                                        <View style={styles.pitch}>
                                            <Text style={styles.pitchNumber}>
                                                {t('threeMonths.pitchPages', { count: Math.ceil(TOTAL_MUSHAF_PAGES / chosenDays) })}
                                            </Text>
                                            <Text style={styles.pitchDate}>{t('threeMonths.pitchUntil', { date: shortDate(chosenDeadline) })}</Text>
                                        </View>
                                    )}
                                    <TouchableOpacity
                                        style={[common.button, common.buttonPrimary, styles.panelButton, chosenDays <= 0 && common.disabled]}
                                        onPress={startPlan}
                                        disabled={chosenDays <= 0}
                                    >
                                        <Text style={common.buttonTextPrimary}>{t('threeMonths.planStart')}</Text>
                                    </TouchableOpacity>
                                </>
                            ) : (
                                <>
                                    {activeDeadline && (
                                        <Text style={styles.planTarget}>{t('threeMonths.planTarget', { name: targetName(plan?.target), date: shortDate(activeDeadline) })}</Text>
                                    )}
                                    <View style={styles.planHead}>
                                        <Text style={styles.planPage}>{t('threeMonths.planPage', { page: currentPage, total: TOTAL_MUSHAF_PAGES })}</Text>
                                        <Text style={[styles.planStatus, progress.ahead < 0 && styles.planBehind]}>
                                            {progress.done ? t('threeMonths.planDone')
                                                : progress.ahead >= 0 ? t('threeMonths.planOnTrack')
                                                    : t('threeMonths.planBehind', { count: -progress.ahead })}
                                        </Text>
                                    </View>
                                    <View style={styles.bar}>
                                        <View style={[styles.barFill, { width: `${(currentPage / TOTAL_MUSHAF_PAGES) * 100}%` }]} />
                                        <View style={[styles.barTarget, { left: `${(progress.targetPage / TOTAL_MUSHAF_PAGES) * 100}%` }]} />
                                    </View>
                                    {!progress.done && (
                                        <Text style={styles.panelText}>
                                            {t('threeMonths.planToday', { page: progress.targetPage })}
                                        </Text>
                                    )}
                                    <View style={styles.panelActions}>
                                        <TouchableOpacity
                                            style={[common.button, common.buttonPrimary, styles.panelButton]}
                                            onPress={() => planHatim && navigation.navigate('QuranPage', { pageNumber: personalHatimNextPage(planHatim), hatimId: planHatim.id })} {...screenLinkProps}
                                        >
                                            <BookOpen size={16} color={theme.headerText} />
                                            <Text style={common.buttonTextPrimary}>{t('threeMonths.planContinue')}</Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity onPress={endPlan} accessibilityRole="button" hitSlop={8}>
                                            <Text style={styles.quietLink}>{t('threeMonths.planEnd')}</Text>
                                        </TouchableOpacity>
                                    </View>
                                </>
                            )}
                        </View>
                    </>
                )}

                {/* Fasts: Recep and Şaban voluntary, Ramazan's owed ones going to the kaza tracker */}
                <Text style={common.groupLabel}>{t('threeMonths.fastsTitle')}</Text>
                {/* The daily fasting question through the season; its answers mark this calendar */}
                <View style={[common.groupCard, common.mbMd]}>
                    <SettingItem
                        title={t('threeMonths.askFasts')}
                        value={!!state?.askFasts}
                        onValueChange={askFasts => state && update(current => ({ ...current, askFasts }))}
                        icon={<BellRing size={16} color={theme.iconPrimary} />}
                        iconColor={theme.iconPrimary}
                        theme={theme}
                        disabled={!state}
                    />
                </View>
                <View style={[common.segmented, styles.monthTabs]} accessibilityRole="radiogroup">
                    {SEASON_MONTHS.map(m => {
                        const selected = m === month;
                        return (
                            <TouchableOpacity
                                key={m}
                                style={[common.segment, selected && common.segmentActive]}
                                onPress={() => setMonth(m)}
                                accessibilityRole="radio"
                                accessibilityState={{ selected }}
                            >
                                <Text style={[common.segmentText, selected && common.segmentTextActive]}>{months[m - 1]}</Text>
                                {selected && <View style={common.segmentGilding} />}
                            </TouchableOpacity>
                        );
                    })}
                </View>
                <View style={[styles.panel, styles.calendarPanel, common.mbLg]}>
                    <View style={styles.week}>
                        {weekdays.map((w, i) => <Text key={i} style={styles.weekday}>{w}</Text>)}
                    </View>
                    <View style={styles.grid}>
                        {Array.from({ length: lead }, (_, i) => <View key={`b${i}`} style={styles.cell} />)}
                        {days.map((day, i) => {
                            const mark: FastMark | undefined = fasts[dateKey(day)];
                            const future = dayDiff(today, day) > 0;
                            const isToday = dayDiff(today, day) === 0;
                            return (
                                <TouchableOpacity
                                    key={i}
                                    style={styles.cell}
                                    onPress={() => toggleFast(day)}
                                    disabled={future || !state}
                                    accessibilityRole="button"
                                    accessibilityLabel={`${months[month - 1]} ${i + 1}: ${mark ? t(`threeMonths.mark_${mark}`) : t('threeMonths.mark_none')}`}
                                >
                                    <View style={[
                                        styles.day,
                                        isToday && styles.dayToday,
                                        mark === 'fasted' && styles.dayFasted,
                                        mark === 'missed' && styles.dayMissed,
                                        future && styles.dayFuture,
                                    ]}>
                                        {mark === 'fasted' ? <Check size={16} color={theme.featuredIcon} strokeWidth={3} />
                                            : mark === 'missed' ? <X size={16} color={theme.error} strokeWidth={3} />
                                                : <Text style={[styles.dayText, future && styles.dayTextFuture]}>{i + 1}</Text>}
                                        {kandilDays.has(dateKey(day)) && <View style={styles.dayStation} />}
                                    </View>
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                    <View style={styles.fastFoot}>
                        <Text style={styles.panelText}>
                            {month === 9
                                ? t('threeMonths.ramadanCount', { count: fasted, missed })
                                : t('threeMonths.fastCount', { count: fasted })}
                        </Text>
                        {fasted > 0 && (
                            <TouchableOpacity style={styles.share} onPress={() => setSharingFasts(true)} accessibilityRole="button" accessibilityLabel={t('threeMonths.share')}>
                                <Share2 size={18} color={theme.iconPrimary} />
                            </TouchableOpacity>
                        )}
                    </View>
                </View>

                {/* Fitre and zekat, due before the bayram */}
                <View style={common.groupCard}>
                    <TouchableOpacity style={common.listRow} onPress={() => navigation.navigate('Zakat')} {...screenLinkProps} accessibilityRole="button">
                        <Coins size={20} color={theme.accent} />
                        <Text style={[common.textStrong, common.flex1]}>{t('zakat.title')}</Text>
                        <ChevronRight size={18} color={theme.textSecondary} />
                    </TouchableOpacity>
                </View>
            </ScrollView>
            {/* Only the fasted days are shown: the missed ones are the user's own business */}
            <CardShareSheet
                visible={sharingFasts}
                onClose={() => setSharingFasts(false)}
                arabic={ARABIC_MONTHS[month]}
                title={t('threeMonths.fastCardTitle', { count: fasted })}
                message={`${months[month - 1]} ${season.hijriYear}`}
                middle={u => <FastMonthStars days={days.map(day => fasts[dateKey(day)] === 'fasted')} u={u} />}
                fileName={`oruc-${season.hijriYear}-${month}`}
            />
        </SafeAreaView>
    );
};
