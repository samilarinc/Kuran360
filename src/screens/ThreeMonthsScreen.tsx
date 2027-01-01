import React, { useEffect, useMemo, useState } from 'react';
import { Alert, AppState, View, Text, TouchableOpacity } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Bell, BellRing, BookOpen, Check, ChevronDown, ChevronRight, ChevronUp, Headphones, Share2, X, type LucideIcon } from 'lucide-react-native';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { AppHeader } from '@/components/AppHeader';
import { CardShareSheet } from '@/components/CardShareSheet';
import { FastMonthStars } from '@/components/FastMonthStars';
import { getJuzStartPage, TOTAL_JUZ, TOTAL_MUSHAF_PAGES } from '@/data/pageMapping';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { useScreenState } from '@/hooks/useScreenState';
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
import { guideTarget } from '@/services/guide';

/** The season's months in Arabic, set in gold on the hero */
const ARABIC_MONTHS: Record<SeasonMonth, string> = { 7: 'رَجَب', 8: 'شَعْبَان', 9: 'رَمَضَان' };

interface ThreeMonthsScreenProps {
    navigation: any;
}

interface SectionProps {
    title: string;
    /** Where the section stands, on the right of its title */
    value?: string;
    open?: boolean;
    /** Without it the section has nothing more to show */
    onToggle?: () => void;
    viewRef?: (view: View | null) => void;
    children?: React.ReactNode;
}

/** A section on the page itself: its title row opens the rest of it */
const Section: React.FC<SectionProps> = ({ title, value, open = false, onToggle, viewRef, children }) => {
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const Chevron = open ? ChevronUp : ChevronDown;
    return (
        <View ref={viewRef} collapsable={false} style={styles.section}>
            <TouchableOpacity
                style={styles.sectionHead}
                onPress={onToggle}
                disabled={!onToggle}
                activeOpacity={0.6}
                accessibilityRole={onToggle ? 'button' : 'header'}
                accessibilityState={onToggle && { expanded: open }}
                aria-expanded={onToggle && open}
            >
                <Text style={styles.sectionTitle}>{title}</Text>
                <Text style={[common.smallText, styles.sectionValue]} numberOfLines={1}>{value}</Text>
                {onToggle && <Chevron size={18} color={theme.textSecondary} />}
            </TouchableOpacity>
            {children}
        </View>
    );
};

/** A secondary action: an icon and a plain word */
const WordAction: React.FC<{ label: string; Icon?: LucideIcon; onPress: () => void; quiet?: boolean; linkProps?: object }> = ({ label, Icon, onPress, quiet, linkProps }) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    return (
        <TouchableOpacity style={styles.wordAction} onPress={onPress} activeOpacity={0.6} accessibilityRole="button" {...linkProps}>
            {Icon && <Icon size={16} color={theme.iconPrimary} />}
            <Text style={[styles.wordActionText, quiet && styles.wordActionQuiet]}>{label}</Text>
        </TouchableOpacity>
    );
};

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
    // Kept while a page opened from here is visited
    const [fastsOpen, setFastsOpen] = useScreenState('fastsOpen', false);
    const [planShown, setPlanShown] = useScreenState('planShown', false);
    const [kandilsOpen, setKandilsOpen] = useScreenState('kandilsOpen', false);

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
        void changeFastLog(change).catch(loadThreeMonths).then(setState);
    };

    const months = t('hijriCalendar.months', { returnObjects: true }) as string[];
    const kandilName = (id: string) => t(`specialDays.names.${id}`);
    const formatDay = (d: Date) => d.toLocaleDateString(locale, { day: 'numeric', month: 'long', weekday: 'long' });

    if (!season) {
        return (
            <SafeAreaView edges={['left', 'right']} style={common.container}>
                <AppHeader title={t('threeMonths.screenTitle')} showBackButton onBackPress={() => navigation.goBack()} />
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
    const pitch = chosenDays > 0 ? t('threeMonths.pitchPages', { count: Math.ceil(TOTAL_MUSHAF_PAGES / chosenDays) }) : undefined;
    const AskIcon = state?.askFasts ? BellRing : Bell;
    const targetName = (target: PlanTarget = 'qadr') =>
        t(target === 'qadr' ? 'specialDays.names.qadr' : 'threeMonths.ramadanEnd');
    const shortDate = (d: Date) => d.toLocaleDateString(locale, { day: 'numeric', month: 'long' });

    // Closed, the calendar counts the current month
    const days = monthDays(season.hijriYear, fastsOpen ? month : currentMonth);
    const fasts = state?.fasts ?? {};
    const fasted = countFasts(fasts, days);
    const missed = countFasts(fasts, days, 'missed');

    const toggleFast = (day: Date, ramadan: boolean) => {
        if (!state) return;
        const key = dateKey(day);
        setState(current => current && withFastMark(current, key, nextFastMark(current.fasts[key], ramadan)).state);
        // Not saved: back to what is stored
        void toggleFastDay(day, ramadan).catch(loadThreeMonths).then(setState);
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

    const askEndPlan = () => Alert.alert(t('threeMonths.planEnd'), t('threeMonths.planEndMessage'), [
        { text: t('threeMonths.planEndCancel'), style: 'cancel' },
        { text: t('threeMonths.planEndConfirm'), style: 'destructive', onPress: endPlan },
    ]);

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

    const seasonDays = SEASON_MONTHS.flatMap(m => monthDays(season.hijriYear, m).map((date, i) => ({ date, month: m, number: i + 1 })));
    const weekday = (d: Date) => (d.getDay() + 6) % 7;
    // Closed, the calendar is the week of today: before Recep the season's first week, on bayram its last
    const anchorIndex = Math.min(seasonDays.length - 1, Math.max(0, dayDiff(season.recepStart, today)));
    const weekStart = anchorIndex - weekday(seasonDays[anchorIndex].date);
    const shownDays = fastsOpen
        ? seasonDays.filter(d => d.month === month)
        : seasonDays.slice(Math.max(0, weekStart), weekStart + 7);
    // Blanks before the first day so weekdays line up (Monday first)
    const lead = weekday(shownDays[0].date);
    const weekdays = Array.from({ length: 7 }, (_, i) =>
        new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: 'narrow' }));
    const toggleCalendar = () => {
        setMonth(currentMonth);
        setFastsOpen(!fastsOpen);
    };

    // What today is about, in the hero: a kandil tonight, else the plan's pages, else in Ramazan the day's juz
    const ramadan = season.phase === 'season' && season.month === 9;
    const tonight = season.kandils.find(k => k.daysAway === 0);
    const readingToday = !!progress && !progress.done;
    const heroShows = tonight ? 'kandil' : readingToday ? 'plan' : ramadan ? 'juz' : null;

    const juz = Math.min(season.day, TOTAL_JUZ);
    const juzPage = getJuzStartPage(juz);
    const readJuz = () => navigation.navigate('QuranPage', { pageNumber: juzPage });
    const listenJuz = () => { readJuz(); void playPage(juzPage); };
    const continuePlan = () => planHatim && navigation.navigate('QuranPage', { pageNumber: personalHatimNextPage(planHatim), hatimId: planHatim.id });
    const openKandil = (id: string) => navigation.navigate('Kandil', { kandilId: id });

    // Tonight's kandil is in the hero, so the closed list shows the one after it
    const shownKandils = kandilsOpen ? season.kandils : season.kandils.filter(k => k.daysAway > 0).slice(0, 1);

    const heroButton = (label: string, onPress: () => void, Icon?: LucideIcon) => (
        <TouchableOpacity style={[common.button, styles.heroButton]} onPress={onPress} activeOpacity={0.8} accessibilityRole="button" {...screenLinkProps}>
            {Icon && <Icon size={16} color={theme.featured} />}
            <Text style={styles.heroButtonText}>{label}</Text>
        </TouchableOpacity>
    );

    /** Plain words to choose from, a gilded rule under the chosen one */
    const renderChoices = <T extends string | number>(options: { value: T; label: string; disabled?: boolean }[], chosen: T, onChoose: (value: T) => void) => (
        <View style={styles.choices} accessibilityRole="radiogroup">
            {options.map(({ value, label, disabled }) => {
                const selected = value === chosen;
                return (
                    <TouchableOpacity
                        key={value}
                        style={[styles.choice, disabled && common.disabled]}
                        onPress={() => onChoose(value)}
                        disabled={disabled}
                        activeOpacity={0.6}
                        accessibilityRole="radio"
                        accessibilityState={{ selected, disabled }}
                    >
                        <Text style={[styles.choiceText, selected && styles.choiceTextChosen]}>{label}</Text>
                        {selected && <View style={styles.choiceRule} />}
                    </TouchableOpacity>
                );
            })}
        </View>
    );

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('threeMonths.screenTitle')}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />
            <ScrollView keepPlace="visit" contentContainerStyle={styles.content}>
                {/* Headed by the month's name like a surah's band: the season as a path with the kandil nights as stations, then today */}
                <View style={styles.hero}>
                    {season.phase !== 'bayram' && <Text style={styles.heroArabic}>{ARABIC_MONTHS[currentMonth]}</Text>}
                    <Text style={styles.heroTitle}>{tonight ? t('threeMonths.tonight', { name: kandilName(tonight.id) }) : headline}</Text>
                    {tonight && <Text style={styles.heroSpan}>{headline}</Text>}
                    <Text style={styles.heroSpan}>{t('threeMonths.span', {
                        from: shortDate(season.recepStart),
                        to: season.fitr.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }),
                    })}</Text>
                    <View ref={guideTarget('three-months-path')} collapsable={false} style={styles.path} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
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
                    {tonight && (
                        <View style={styles.heroToday}>
                            {heroButton(t('threeMonths.nightPage'), () => openKandil(tonight.id))}
                        </View>
                    )}
                    {heroShows === 'plan' && progress && (
                        <View style={styles.heroToday}>
                            <Text style={styles.heroTask}>{t('threeMonths.planToday', { page: progress.targetPage })}</Text>
                            {heroButton(t('threeMonths.planContinue'), continuePlan, BookOpen)}
                        </View>
                    )}
                    {heroShows === 'juz' && (
                        <View style={styles.heroToday}>
                            <Text style={styles.heroTask}>{t('threeMonths.mukabeleToday', { juz })}</Text>
                            <View style={styles.heroActions}>
                                {heroButton(t('threeMonths.mukabeleRead'), readJuz, BookOpen)}
                                <TouchableOpacity style={styles.wordAction} onPress={listenJuz} activeOpacity={0.6} accessibilityRole="button">
                                    <Headphones size={16} color={theme.featuredIcon} />
                                    <Text style={styles.heroWord}>{t('threeMonths.mukabeleListen')}</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    )}
                </View>

                {/* Fasts: Recep and Şaban voluntary, Ramazan's owed ones going to the kaza tracker. This week, or opened the whole months */}
                <Section
                    viewRef={guideTarget('three-months-fasts')}
                    title={t('threeMonths.fastsTitle')}
                    value={(fastsOpen ? month : currentMonth) === 9
                        ? t('threeMonths.ramadanCount', { count: fasted, missed })
                        : t('threeMonths.fastCount', { count: fasted })}
                    open={fastsOpen}
                    onToggle={toggleCalendar}
                >
                    {fastsOpen && renderChoices(SEASON_MONTHS.map(m => ({ value: m, label: months[m - 1] })), month, setMonth)}
                    <View style={styles.week}>
                        {weekdays.map((w, i) => <Text key={i} style={styles.weekday}>{w}</Text>)}
                    </View>
                    <View style={styles.grid}>
                        {Array.from({ length: lead }, (_, i) => <View key={`b${i}`} style={styles.cell} />)}
                        {shownDays.map(({ date, month: dayMonth, number }) => {
                            const key = dateKey(date);
                            const mark: FastMark | undefined = fasts[key];
                            const future = dayDiff(today, date) > 0;
                            const isToday = dayDiff(today, date) === 0;
                            return (
                                <TouchableOpacity
                                    key={key}
                                    style={styles.cell}
                                    onPress={() => toggleFast(date, dayMonth === 9)}
                                    disabled={future || !state}
                                    accessibilityRole="button"
                                    accessibilityLabel={`${months[dayMonth - 1]} ${number}: ${mark ? t(`threeMonths.mark_${mark}`) : t('threeMonths.mark_none')}`}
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
                                                : <Text style={[styles.dayText, future && styles.dayTextFuture]}>{number}</Text>}
                                        {kandilDays.has(key) && <View style={styles.dayStation} />}
                                    </View>
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                    {fastsOpen && (
                        <View style={styles.sectionFoot}>
                            {/* The daily fasting question through the season; its answers mark this calendar */}
                            <TouchableOpacity
                                style={[styles.wordAction, !state && common.disabled]}
                                onPress={() => state && update(current => ({ ...current, askFasts: !current.askFasts }))}
                                disabled={!state}
                                activeOpacity={0.6}
                                accessibilityRole="switch"
                                accessibilityState={{ checked: !!state?.askFasts, disabled: !state }}
                            >
                                <AskIcon size={16} color={state?.askFasts ? theme.accent : theme.textSecondary} />
                                <View style={styles.choice}>
                                    <Text style={[styles.choiceText, state?.askFasts && styles.choiceTextChosen]}>{t('threeMonths.askFasts')}</Text>
                                    {state?.askFasts && <View style={styles.choiceRule} />}
                                </View>
                            </TouchableOpacity>
                            {fasted > 0 && <WordAction label={t('threeMonths.share')} Icon={Share2} onPress={() => setSharingFasts(true)} />}
                        </View>
                    )}
                </Section>

                {/* Mukabele: in Ramazan the day's juz, read or listened to (the 1st day is the 1st juz) */}
                {ramadan && heroShows !== 'juz' && (
                    <Section title={t('threeMonths.mukabeleTitle')} value={t('threeMonths.mukabeleToday', { juz })}>
                        <View style={styles.sectionActions}>
                            <WordAction label={t('threeMonths.mukabeleRead')} Icon={BookOpen} onPress={readJuz} linkProps={screenLinkProps} />
                            <WordAction label={t('threeMonths.mukabeleListen')} Icon={Headphones} onPress={listenJuz} />
                        </View>
                    </Section>
                )}

                {/* Reading plan: the whole Quran by the Kadir night or by the end of Ramazan */}
                {progress ? (
                    <Section
                        viewRef={guideTarget('three-months-plan')}
                        title={t('threeMonths.planTitle')}
                        value={progress.done ? t('threeMonths.planDone')
                            : progress.ahead >= 0 ? t('threeMonths.planOnTrack')
                                : t('threeMonths.planBehind', { count: -progress.ahead })}
                        open={planShown}
                        onToggle={() => setPlanShown(!planShown)}
                    >
                        <Text style={styles.planPage}>{t('threeMonths.planPage', { page: currentPage, total: TOTAL_MUSHAF_PAGES })}</Text>
                        <View style={styles.bar}>
                            <View style={[styles.barFill, { width: `${(currentPage / TOTAL_MUSHAF_PAGES) * 100}%` }]} />
                            <View style={[styles.barTarget, { left: `${(progress.targetPage / TOTAL_MUSHAF_PAGES) * 100}%` }]} />
                        </View>
                        {readingToday && heroShows !== 'plan' && (
                            <View style={styles.sectionFoot}>
                                <Text style={common.smallText}>{t('threeMonths.planToday', { page: progress.targetPage })}</Text>
                                <WordAction label={t('threeMonths.planContinue')} Icon={BookOpen} onPress={continuePlan} linkProps={screenLinkProps} />
                            </View>
                        )}
                        {planShown && (
                            <View style={styles.sectionFoot}>
                                {activeDeadline && (
                                    <Text style={styles.planTarget}>{t('threeMonths.planTarget', { name: targetName(plan?.target), date: shortDate(activeDeadline) })}</Text>
                                )}
                                {progress.done && <WordAction label={t('threeMonths.planContinue')} Icon={BookOpen} onPress={continuePlan} linkProps={screenLinkProps} />}
                                <WordAction label={t('threeMonths.planEnd')} onPress={askEndPlan} quiet />
                            </View>
                        )}
                    </Section>
                ) : planOpen && (
                    <Section
                        viewRef={guideTarget('three-months-plan')}
                        title={t('threeMonths.planTitle')}
                        value={planShown ? undefined : pitch}
                        open={planShown}
                        onToggle={() => setPlanShown(!planShown)}
                    >
                        {planShown && (
                            <>
                                {renderChoices(
                                    (['qadr', 'ramadanEnd'] as PlanTarget[]).map(value => ({ value, label: targetName(value), disabled: !isOpen(planDeadline(season, value)) })),
                                    effectiveTarget,
                                    setPlanTarget,
                                )}
                                <View style={styles.pitch}>
                                    {chosenDeadline && chosenDays > 0 && (
                                        <View style={common.flex1}>
                                            <Text style={styles.pitchNumber}>{pitch}</Text>
                                            <Text style={common.smallText}>{t('threeMonths.pitchUntil', { date: shortDate(chosenDeadline) })}</Text>
                                        </View>
                                    )}
                                    <TouchableOpacity
                                        style={[common.button, common.buttonPrimary, chosenDays <= 0 && common.disabled]}
                                        onPress={startPlan}
                                        disabled={chosenDays <= 0}
                                        accessibilityRole="button"
                                    >
                                        <Text style={common.buttonTextPrimary}>{t('threeMonths.planStart')}</Text>
                                    </TouchableOpacity>
                                </View>
                            </>
                        )}
                    </Section>
                )}

                {/* The next kandil night, or opened all four, each with its own page; the diamond is the same station as on the path */}
                <Section viewRef={guideTarget('three-months-kandils')} title={t('threeMonths.kandils')} open={kandilsOpen} onToggle={() => setKandilsOpen(!kandilsOpen)}>
                    {shownKandils.map((k, i) => {
                        const past = k.daysAway < 0;
                        const when = k.daysAway === 0 ? t('threeMonths.tonightShort')
                            : k.daysAway === 1 ? t('threeMonths.tomorrowNightShort')
                                : past ? null : t('threeMonths.daysAway', { count: k.daysAway });
                        return (
                            <TouchableOpacity
                                key={k.id}
                                style={[common.listRow, styles.row, i > 0 && common.listRowDivider]}
                                onPress={() => openKandil(k.id)} {...screenLinkProps}
                                activeOpacity={0.6}
                                accessibilityRole="button"
                            >
                                <View style={[common.diamondMark, styles.rowStation, past ? styles.rowStationPast : k.daysAway === 0 ? styles.rowStationTonight : styles.rowStationAhead]} />
                                <View style={styles.rowBody}>
                                    <Text style={[styles.kandilName, past && styles.past]}>{kandilName(k.id)}</Text>
                                    <Text style={common.smallText}>{t('threeMonths.evening', { date: formatDay(k.startDate) })}</Text>
                                </View>
                                {when && <Text style={[styles.when, k.daysAway === 0 && styles.whenTonight]}>{when}</Text>}
                                <ChevronRight size={18} color={theme.textSecondary} />
                            </TouchableOpacity>
                        );
                    })}
                </Section>

                {/* Fitre and zekat, due before the bayram */}
                <TouchableOpacity style={[styles.section, styles.sectionHead, styles.sectionLast]} onPress={() => navigation.navigate('Zakat')} {...screenLinkProps} activeOpacity={0.6} accessibilityRole="button">
                    <Text style={[styles.sectionTitle, common.flex1]}>{t('zakat.title')}</Text>
                    <ChevronRight size={18} color={theme.textSecondary} />
                </TouchableOpacity>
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
