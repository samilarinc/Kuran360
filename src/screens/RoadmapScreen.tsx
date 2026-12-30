import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LayoutAnimation, Linking, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Line } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import {
    BookMarked, BookOpen, Bug, CalendarDays, ChevronDown, ChevronRight, ChevronUp, Clock, HandHeart, Headphones, Lightbulb,
    LucideIcon, MessageCircle, MessageSquarePlus, Palette, Server, Smartphone, User,
} from 'lucide-react-native';
import { GitHubLogo } from '@/components/BrandLogos';
import { AppHeader } from '@/components/AppHeader';
import { guideTarget } from '@/services/guide';
import { RubElHizb } from '@/components/RubElHizb';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useBugReport } from '@/contexts/BugReportContext';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { MILESTONES, PHASES, PLANS, REPO_COMMIT_URL, RoadmapArea, RoadmapLang } from '@/data/roadmap';
import { fetchRoadmapIssues, newIssueUrl, REPO_URL, RoadmapIssue } from '@/services/githubIssues';
import { externalLinkProps } from '@/navigation/webLinks';
import { createStyles, STAR, TODAY_STAR } from './RoadmapScreen.styles';

interface RoadmapScreenProps {
    navigation: any;
}

const MONTHS: Record<RoadmapLang, string[]> = {
    tr: ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'],
    en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};

// Written out by hand: Hermes on older Androids has no full Intl month names
const formatDate = (date: string, lang: RoadmapLang, withDay = true) => {
    const [y, m, d] = date.split('-').map(Number);
    const month = MONTHS[lang][m - 1];
    if (!withDay) return `${month} ${y}`;
    return lang === 'en' ? `${month} ${d}, ${y}` : `${d} ${month} ${y}`;
};

const isoDay = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const DAY_MS = 86_400_000;
const days = (from: string, to: string) => Math.max(1, (Date.parse(to) - Date.parse(from)) / DAY_MS);

/** The topics in the order the filter shows them */
const AREAS: { area: RoadmapArea; icon: LucideIcon }[] = [
    { area: 'quran', icon: BookOpen },
    { area: 'listening', icon: Headphones },
    { area: 'prayer', icon: Clock },
    { area: 'tafsir', icon: BookMarked },
    { area: 'dua', icon: HandHeart },
    { area: 'calendar', icon: CalendarDays },
    { area: 'platform', icon: Smartphone },
    { area: 'design', icon: Palette },
    { area: 'account', icon: User },
    { area: 'infra', icon: Server },
];
const AREA_ICON = Object.fromEntries(AREAS.map(({ area, icon }) => [area, icon])) as Record<RoadmapArea, LucideIcon>;

/** The share of the bar the plans ahead take, next to the road so far */
const AHEAD_SHARE = 0.12;

/** Open issues listed before the link to all of them */
const ISSUES_SHOWN = 8;

export const RoadmapScreen: React.FC<RoadmapScreenProps> = ({ navigation }) => {
    const { t, i18n } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { openBugReport } = useBugReport();
    const reduceMotion = useReduceMotion();
    const wide = useWindowDimensions().width >= 768;
    const lang: RoadmapLang = i18n.language?.startsWith('en') ? 'en' : 'tr';

    const today = isoDay(new Date());
    const current = PHASES.find((p) => !p.to) ?? PHASES[PHASES.length - 1];
    const first = MILESTONES[0]?.date ?? PHASES[0].from;

    const [area, setArea] = useState<RoadmapArea | null>(null);
    const [open, setOpen] = useState<Set<number>>(() => new Set([current.number]));
    const scrollRef = useRef<ScrollView>(null);
    const phaseY = useRef<Record<number, number>>({});
    const pendingJump = useRef<number | null>(null);
    // null: not loaded, or GitHub couldn't be reached and nothing is cached
    const [issues, setIssues] = useState<RoadmapIssue[] | null>(null);

    useEffect(() => {
        let alive = true;
        void fetchRoadmapIssues().then((list) => { if (alive) setIssues(list); });
        return () => { alive = false; };
    }, []);

    const animate = () => {
        if (!reduceMotion) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    };

    const counts = useMemo(() => {
        const c: Partial<Record<RoadmapArea, number>> = {};
        for (const m of MILESTONES) c[m.area] = (c[m.area] ?? 0) + 1;
        for (const p of PLANS) c[p.area] = (c[p.area] ?? 0) + 1;
        for (const i of issues ?? []) if (i.area) c[i.area] = (c[i.area] ?? 0) + 1;
        return c;
    }, [issues]);
    const areas = AREAS.filter((a) => counts[a.area]);

    // Newest first: the running phase on top, and in each phase its latest step
    const phases = useMemo(
        () =>
            [...PHASES].reverse().map((phase) => ({
                ...phase,
                milestones: MILESTONES.filter((m) => m.date >= phase.from && (!phase.to || m.date <= phase.to)).reverse(),
            })),
        [],
    );
    const plans = PLANS.filter((p) => !area || p.area === area);
    const shownIssues = (issues ?? []).filter((i) => !area || i.area === area);
    const shownPhases = phases
        .map((phase) => ({ ...phase, shown: phase.milestones.filter((m) => !area || m.area === area) }))
        .filter((phase) => phase.shown.length > 0);

    // The bar: each phase as long as it lasted, then a dashed stretch for what comes next
    const segments = PHASES.map((p) => ({ phase: p, length: days(p.from, p.to || today) }));
    const travelled = segments.reduce((sum, s) => sum + s.length, 0);
    const ahead = travelled * AHEAD_SHARE;
    const todayAt = travelled / (travelled + ahead);

    const pickArea = (next: RoadmapArea | null) => {
        animate();
        setArea(next);
    };

    const togglePhase = (number: number) => {
        animate();
        setOpen((prev) => {
            const next = new Set(prev);
            if (next.has(number)) next.delete(number);
            else next.add(number);
            return next;
        });
    };

    const scrollToPhase = (number: number) => {
        const y = phaseY.current[number];
        if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: !reduceMotion });
    };

    const jumpTo = (number: number) => {
        if (area !== null) {
            // Clearing the topic filter brings back the phases above, so the stored position is stale:
            // scroll once the phase is laid out again
            pendingJump.current = number;
            setArea(null);
        }
        setOpen((prev) => new Set(prev).add(number));
        if (area === null) requestAnimationFrame(() => scrollToPhase(number));
    };

    const renderFilter = (key: string, label: string, count: number, active: boolean, onPress: () => void, Icon?: LucideIcon) => (
        <Pressable
            key={key}
            style={[styles.filter, active && styles.filterActive]}
            onPress={onPress}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            aria-checked={active}
        >
            {Icon && <Icon size={16} color={active ? theme.featuredIcon : theme.iconPrimary} />}
            <Text style={[styles.filterText, active && styles.filterTextActive]}>{label}</Text>
            <Text style={[styles.filterCount, active && styles.filterCountActive]}>{count}</Text>
        </Pressable>
    );

    const filters = (
        <>
            {renderFilter('all', t('roadmap.filterAll'), MILESTONES.length + PLANS.length + (issues?.length ?? 0), area === null, () => pickArea(null))}
            {areas.map(({ area: a, icon }) =>
                renderFilter(a, t(`roadmap.area.${a}`), counts[a] ?? 0, area === a, () => pickArea(area === a ? null : a), icon),
            )}
        </>
    );

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('screenTitles.roadmap')}
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />
            <ScrollView ref={scrollRef} contentContainerStyle={styles.content}>
                <View style={styles.hero}>
                    <Text style={styles.heroTitle} accessibilityRole="header">{t('roadmap.heroTitle')}</Text>
                    <Text style={styles.heroText}>
                        {t('roadmap.heroText', { since: formatDate(first, lang, false), count: MILESTONES.length })}
                    </Text>

                    <View ref={guideTarget('roadmap-journey')} collapsable={false} style={styles.journey}>
                        <View style={styles.journeyBar}>
                            {segments.map(({ phase, length }) => (
                                <Pressable
                                    key={phase.number}
                                    style={[
                                        styles.journeySegment,
                                        { flex: length },
                                        phase.number === current.number && styles.journeySegmentCurrent,
                                    ]}
                                    hitSlop={{ top: 12, bottom: 12 }}
                                    onPress={() => jumpTo(phase.number)}
                                    accessibilityRole="button"
                                    accessibilityLabel={t('roadmap.jumpTo', { number: phase.number, name: phase.name[lang] })}
                                />
                            ))}
                            <View style={[styles.journeyAhead, { flex: ahead }]} />
                            <View style={[styles.journeyToday, { left: `${todayAt * 100}%` }]} pointerEvents="none">
                                <RubElHizb size={18} color={theme.featuredIcon} fill={theme.featuredIcon} />
                            </View>
                        </View>
                        <View style={styles.journeyLabels}>
                            <Text style={styles.journeyLabel}>{formatDate(first, lang, false)}</Text>
                            <Text style={styles.journeyLabel}>{t('roadmap.ahead')}</Text>
                        </View>
                        <Text style={styles.journeyNow}>
                            {t('roadmap.nowIn', { number: current.number })}{' '}
                            <Text style={styles.journeyNowName}>{current.name[lang]}</Text>
                        </Text>
                    </View>
                </View>

                <View ref={guideTarget('roadmap-filters')} collapsable={false}>
                    {wide ? (
                        <View style={[styles.filters, styles.filtersWrap]} accessibilityRole="radiogroup" accessibilityLabel={t('roadmap.filterLabel')}>
                            {filters}
                        </View>
                    ) : (
                        <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            style={styles.filtersScroll}
                            contentContainerStyle={[styles.filters, styles.filtersInner]}
                            accessibilityRole="radiogroup"
                            accessibilityLabel={t('roadmap.filterLabel')}
                        >
                            {filters}
                        </ScrollView>
                    )}
                </View>

                {plans.length > 0 && (
                    <>
                        <Text style={styles.sectionLabel} accessibilityRole="header">{t('roadmap.plansTitle')}</Text>
                        <View style={styles.thread}>
                            <View style={styles.railAhead} pointerEvents="none">
                                <Svg width={2} height="100%">
                                    <Line x1={1} y1={0} x2={1} y2="100%" stroke={theme.accent} strokeWidth={2} strokeDasharray="4 5" />
                                </Svg>
                            </View>
                            {plans.map((plan) => (
                                <View key={plan.title.tr} style={styles.item}>
                                    <View style={styles.star}>
                                        <RubElHizb size={STAR} color={theme.accent} fill={theme.background} />
                                    </View>
                                    <Text style={styles.planStatus}>{t(`roadmap.status.${plan.status}`)}</Text>
                                    <Text style={styles.planTitle}>{plan.title[lang]}</Text>
                                    <Text style={styles.itemDetail}>{plan.detail[lang]}</Text>
                                </View>
                            ))}
                            <View style={styles.today}>
                                <RubElHizb size={TODAY_STAR} color={theme.accent} fill={theme.accent} />
                                <Text style={styles.todayText}>{t('roadmap.today', { date: formatDate(today, lang) })}</Text>
                            </View>
                        </View>
                    </>
                )}
                {plans.length === 0 && (
                    <View style={[styles.today, styles.todayAlone]}>
                        <RubElHizb size={TODAY_STAR} color={theme.accent} fill={theme.accent} />
                        <Text style={styles.todayText}>{t('roadmap.today', { date: formatDate(today, lang) })}</Text>
                    </View>
                )}

                {issues !== null && (area === null || shownIssues.length > 0) && (
                    <>
                        <Text style={styles.sectionLabel} accessibilityRole="header">{t('roadmap.issuesTitle')}</Text>
                        <View style={[common.groupCard, styles.issues]}>
                            {shownIssues.length === 0 && <Text style={styles.issuesEmpty}>{t('roadmap.issuesEmpty')}</Text>}
                            {shownIssues.slice(0, ISSUES_SHOWN).map((issue, i) => {
                                const KindIcon = issue.kind === 'bug' ? Bug : Lightbulb;
                                const AreaIcon = issue.area ? AREA_ICON[issue.area] : null;
                                return (
                                    <Pressable
                                        key={issue.number}
                                        style={[styles.issueRow, i > 0 && styles.issueRowDivider]}
                                        onPress={() => Linking.openURL(issue.url)} {...externalLinkProps(issue.url)}
                                        accessibilityRole="link"
                                        accessibilityLabel={t('roadmap.issueLabel', { number: issue.number, title: issue.title })}
                                    >
                                        <View style={styles.issueBody}>
                                            <View style={styles.itemMeta}>
                                                <View style={styles.itemArea}>
                                                    <KindIcon size={13} color={theme.accent} />
                                                    <Text style={styles.issueKind}>{t(`roadmap.issueKind.${issue.kind}`)}</Text>
                                                </View>
                                                {AreaIcon && issue.area && (
                                                    <View style={styles.itemArea}>
                                                        <AreaIcon size={13} color={theme.textSecondary} />
                                                        <Text style={styles.itemAreaText}>{t(`roadmap.area.${issue.area}`)}</Text>
                                                    </View>
                                                )}
                                                {issue.comments > 0 && (
                                                    <View style={styles.itemArea}>
                                                        <MessageCircle size={13} color={theme.textSecondary} />
                                                        <Text style={styles.itemAreaText}>{issue.comments}</Text>
                                                    </View>
                                                )}
                                                <Text style={styles.itemCommit}>#{issue.number}</Text>
                                            </View>
                                            <Text style={styles.issueTitle}>{issue.title}</Text>
                                        </View>
                                        <ChevronRight size={18} color={theme.textSecondary} />
                                    </Pressable>
                                );
                            })}
                            <Pressable
                                style={[styles.issueRow, styles.issueRowDivider]}
                                onPress={() => Linking.openURL(`${REPO_URL}/issues`)} {...externalLinkProps(`${REPO_URL}/issues`)}
                                accessibilityRole="link"
                            >
                                <GitHubLogo size={16} color={theme.iconPrimary} />
                                <Text style={styles.issuesAll}>{t('roadmap.issuesAll', { count: issues.length })}</Text>
                            </Pressable>
                        </View>
                    </>
                )}

                <Text style={styles.sectionLabel} accessibilityRole="header">{t('roadmap.pastTitle')}</Text>

                {shownPhases.map((phase) => {
                    // A topic filter shows every phase's matching steps at once
                    const expanded = area !== null || open.has(phase.number);
                    const running = !phase.to;
                    return (
                        <View
                            key={phase.number}
                            style={styles.phase}
                            onLayout={(e) => {
                                phaseY.current[phase.number] = e.nativeEvent.layout.y;
                                if (pendingJump.current === phase.number) {
                                    pendingJump.current = null;
                                    scrollToPhase(phase.number);
                                }
                            }}
                        >
                            <View style={styles.cartouche}>
                                <View style={styles.cartoucheInner}>
                                    <View style={styles.cartoucheStarLeft}>
                                        <RubElHizb size={14} color={theme.accent} fill={running ? theme.accent : theme.surface} />
                                    </View>
                                    <View style={styles.cartoucheStarRight}>
                                        <RubElHizb size={14} color={theme.accent} fill={running ? theme.accent : theme.surface} />
                                    </View>
                                    <Text style={styles.phaseNumber}>{t('roadmap.phase', { number: phase.number })}</Text>
                                    <Text style={styles.phaseName} accessibilityRole="header">{phase.name[lang]}</Text>
                                    <Text style={styles.phaseDates}>
                                        {formatDate(phase.from, lang, false)} – {running ? t('roadmap.ongoing') : formatDate(phase.to, lang, false)}
                                    </Text>
                                </View>
                            </View>
                            {area === null && <Text style={styles.phaseText}>{phase.text[lang]}</Text>}
                            {area === null && (
                                <Pressable
                                    style={styles.toggle}
                                    onPress={() => togglePhase(phase.number)}
                                    accessibilityRole="button"
                                    accessibilityState={{ expanded }}
                                    aria-expanded={expanded}
                                >
                                    <Text style={styles.toggleText}>
                                        {expanded ? t('roadmap.hideSteps') : t('roadmap.showSteps', { count: phase.milestones.length })}
                                    </Text>
                                    {expanded
                                        ? <ChevronUp size={18} color={theme.iconPrimary} />
                                        : <ChevronDown size={18} color={theme.iconPrimary} />}
                                </Pressable>
                            )}
                            {expanded && (
                                <View style={[styles.thread, area !== null && { marginTop: SPACING_TOP }]}>
                                    {phase.shown.map((m, i) => {
                                        const Icon = AREA_ICON[m.area];
                                        const latest = running && i === 0 && area === null;
                                        return (
                                            <View key={m.commit} style={styles.item}>
                                                {i < phase.shown.length - 1 && <View style={styles.railSegment} pointerEvents="none" />}
                                                <View style={styles.star}>
                                                    <RubElHizb size={STAR} color={theme.accent} fill={latest ? theme.accent : theme.background} />
                                                </View>
                                                <View style={styles.itemMeta}>
                                                    <Text style={styles.itemDate}>{formatDate(m.date, lang)}</Text>
                                                    <View style={styles.itemArea}>
                                                        <Icon size={13} color={theme.textSecondary} />
                                                        <Text style={styles.itemAreaText}>{t(`roadmap.area.${m.area}`)}</Text>
                                                    </View>
                                                    <Text
                                                        style={styles.itemCommit}
                                                        onPress={() => Linking.openURL(REPO_COMMIT_URL + m.commit)} {...externalLinkProps(REPO_COMMIT_URL + m.commit)}
                                                        accessibilityRole="link"
                                                        accessibilityLabel={t('roadmap.commitLabel', { commit: m.commit })}
                                                    >
                                                        {m.commit}
                                                    </Text>
                                                </View>
                                                <Text style={styles.itemTitle}>{m[lang].title}</Text>
                                                <Text style={styles.itemDetail}>{m[lang].detail}</Text>
                                            </View>
                                        );
                                    })}
                                </View>
                            )}
                        </View>
                    );
                })}

                <View ref={guideTarget('roadmap-feedback')} collapsable={false} style={styles.feedback}>
                    <Text style={styles.feedbackTitle} accessibilityRole="header">{t('roadmap.feedbackTitle')}</Text>
                    <Text style={styles.feedbackText}>{t('roadmap.feedbackText')}</Text>
                    <View style={styles.feedbackButtons}>
                        <Pressable style={styles.feedbackButton} onPress={openBugReport} accessibilityRole="button">
                            <MessageSquarePlus size={18} color={theme.featuredIcon} />
                            <Text style={styles.feedbackButtonText}>{t('roadmap.feedbackButton')}</Text>
                        </Pressable>
                        <Pressable
                            style={[styles.feedbackButton, styles.feedbackButtonSecondary]}
                            onPress={() => Linking.openURL(newIssueUrl('idea', t('roadmap.githubIssueIntro')))} {...externalLinkProps(newIssueUrl('idea', t('roadmap.githubIssueIntro')))}
                            accessibilityRole="link"
                        >
                            <GitHubLogo size={18} color={theme.iconPrimary} />
                            <Text style={[styles.feedbackButtonText, styles.feedbackButtonSecondaryText]}>{t('roadmap.githubButton')}</Text>
                        </Pressable>
                    </View>
                </View>
            </ScrollView>
        </SafeAreaView>
    );
};

const SPACING_TOP = 16;
