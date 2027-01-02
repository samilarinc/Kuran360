import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LayoutAnimation, Linking, Pressable, Text, View } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Line } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { Bug, ChevronDown, ChevronUp, Lightbulb, MessageSquarePlus } from 'lucide-react-native';
import { GitHubLogo } from '@/components/BrandLogos';
import { AppHeader } from '@/components/AppHeader';
import { SelectBox } from '@/components/SelectBox';
import { guideTarget } from '@/services/guide';
import { RubElHizb } from '@/components/RubElHizb';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useBugReport } from '@/contexts/BugReportContext';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { MILESTONES, PHASES, PLANS, REPO_COMMIT_URL, RoadmapArea, RoadmapLang } from '@/data/roadmap';
import { fetchRoadmapIssues, newIssueUrl, REPO_URL, RoadmapIssue } from '@/services/githubIssues';
import { externalLinkProps } from '@/navigation/webLinks';
import { createStyles, GROUP_STAR, PHASE_STAR } from './RoadmapScreen.styles';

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
const AREAS: RoadmapArea[] = ['quran', 'listening', 'prayer', 'tafsir', 'dua', 'calendar', 'platform', 'design', 'account', 'infra'];

/** The share of the bar the plans ahead take, next to the road so far */
const AHEAD_SHARE = 0.12;

/** The topic filter's first choice */
const ALL = 'all';

/** Open issues listed before the link to all of them */
const ISSUES_SHOWN = 5;

export const RoadmapScreen: React.FC<RoadmapScreenProps> = ({ navigation }) => {
    const { t, i18n } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { openBugReport } = useBugReport();
    const reduceMotion = useReduceMotion();
    const lang: RoadmapLang = i18n.language?.startsWith('en') ? 'en' : 'tr';

    const today = isoDay(new Date());
    const current = PHASES.find((p) => !p.to) ?? PHASES[PHASES.length - 1];
    const first = MILESTONES[0]?.date ?? PHASES[0].from;

    const [area, setArea] = useState<RoadmapArea | null>(null);
    // Opened rows: a phase by its number, a group of plans by its status, a step by its commit, a plan by its title
    const [open, setOpen] = useState<ReadonlySet<number | string>>(() => new Set(PLANS.map((p) => p.status)));
    const scrollRef = useRef<ScrollView>(null);
    const pastY = useRef(0);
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

    const areas = useMemo(() => {
        const used = new Set([...MILESTONES, ...PLANS, ...(issues ?? [])].map((item) => item.area));
        return AREAS.filter((a) => used.has(a));
    }, [issues]);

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
    const planGroups = [...new Set(plans.map((p) => p.status))]
        .map((status) => ({ status, plans: plans.filter((p) => p.status === status) }));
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

    const toggle = (key: number | string) => {
        animate();
        setOpen((prev) => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });
    };

    const scrollToPhase = (number: number) => {
        const y = phaseY.current[number];
        if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, pastY.current + y - 8), animated: !reduceMotion });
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

    /** A heading on the road (a group of plans or a phase) that opens its items */
    const renderHeading = (key: number | string, title: React.ReactNode, expanded: boolean) => {
        const Chevron = expanded ? ChevronUp : ChevronDown;
        return (
            <Pressable
                style={styles.heading}
                onPress={() => toggle(key)}
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                aria-expanded={expanded}
            >
                {title}
                <Chevron size={20} color={theme.accent} />
            </Pressable>
        );
    };

    /** An item inside a heading; its text opens underneath */
    const renderItem = (key: string, title: string, content: React.ReactNode) => {
        const expanded = open.has(key);
        return (
            <View key={key} style={styles.item}>
                <Pressable
                    style={styles.itemRow}
                    onPress={() => toggle(key)}
                    accessibilityRole="button"
                    accessibilityState={{ expanded }}
                    aria-expanded={expanded}
                >
                    <Text style={[styles.itemTitle, expanded && styles.itemTitleOpen]}>{title}</Text>
                </Pressable>
                {expanded && <View style={styles.itemBody}>{content}</View>}
            </View>
        );
    };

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

                <View style={styles.listHead}>
                    <Text style={styles.listTitle} accessibilityRole="header">{plans.length > 0 && t('roadmap.plansTitle')}</Text>
                    <View ref={guideTarget('roadmap-filters')} collapsable={false}>
                        <SelectBox
                            variant="text"
                            accessibilityLabel={t('roadmap.filterLabel')}
                            options={[{ value: ALL, label: t('roadmap.filterAll') }, ...areas.map((a) => ({ value: a, label: t(`roadmap.area.${a}`) }))]}
                            value={area ?? ALL}
                            onChange={(value) => pickArea(value === ALL ? null : (value as RoadmapArea))}
                        />
                    </View>
                </View>

                {plans.length > 0 && (
                    <View style={styles.thread}>
                        <View style={styles.railAhead} pointerEvents="none">
                            <Svg width={2} height="100%">
                                <Line x1={1} y1={0} x2={1} y2="100%" stroke={theme.accent} strokeWidth={2} strokeDasharray="4 5" />
                            </Svg>
                        </View>
                        {planGroups.map((group) => {
                            const expanded = open.has(group.status);
                            return (
                                <View key={group.status} style={styles.group}>
                                    <View style={styles.star}>
                                        <RubElHizb size={GROUP_STAR} color={theme.accent} fill={theme.background} />
                                    </View>
                                    {renderHeading(
                                        group.status,
                                        <Text style={styles.headingText} accessibilityRole="header">{t(`roadmap.status.${group.status}`)}</Text>,
                                        expanded,
                                    )}
                                    {expanded && group.plans.map((plan) => renderItem(
                                        plan.title.tr, plan.title[lang], <Text style={styles.detail}>{plan.detail[lang]}</Text>,
                                    ))}
                                </View>
                            );
                        })}
                    </View>
                )}

                <View style={styles.thread} onLayout={(e) => { pastY.current = e.nativeEvent.layout.y; }}>
                    <View style={[styles.group, styles.today]}>
                        {shownPhases.length > 0 && <View style={styles.rail} pointerEvents="none" />}
                        <View style={styles.star}>
                            <RubElHizb size={PHASE_STAR} color={theme.accent} fill={theme.accent} />
                        </View>
                        <Text style={styles.todayText} accessibilityRole="header">{t('roadmap.today', { date: formatDate(today, lang) })}</Text>
                        <View style={styles.todayRule} />
                    </View>

                    {shownPhases.map((phase, p) => {
                        // A topic filter shows every phase's matching steps at once
                        const filtered = area !== null;
                        const expanded = filtered || open.has(phase.number);
                        const title = (
                            <View style={styles.phaseHeading}>
                                <Text style={styles.headingText} accessibilityRole="header">{phase.name[lang]}</Text>
                                <Text style={styles.phaseDates}>{phase.to ? formatDate(phase.to, lang, false) : t('roadmap.ongoing')}</Text>
                            </View>
                        );
                        return (
                            <View
                                key={phase.number}
                                style={styles.group}
                                onLayout={(e) => {
                                    phaseY.current[phase.number] = e.nativeEvent.layout.y;
                                    if (pendingJump.current === phase.number) {
                                        pendingJump.current = null;
                                        scrollToPhase(phase.number);
                                    }
                                }}
                            >
                                {p < shownPhases.length - 1 && <View style={styles.rail} pointerEvents="none" />}
                                <View style={styles.star}>
                                    <RubElHizb size={PHASE_STAR} color={theme.accent} fill={theme.background} />
                                    <Text style={styles.phaseNumber} accessibilityLabel={t('roadmap.phase', { number: phase.number })}>{phase.number}</Text>
                                </View>
                                {filtered ? <View style={styles.heading}>{title}</View> : renderHeading(phase.number, title, expanded)}
                                {expanded && !filtered && <Text style={styles.phaseText}>{phase.text[lang]}</Text>}
                                {expanded && phase.shown.map((m) => renderItem(m.commit, m[lang].title, (
                                    <>
                                        <Text style={styles.detail}>{m[lang].detail}</Text>
                                        <View style={styles.stepMeta}>
                                            <Text style={styles.stepDate}>{formatDate(m.date, lang)}</Text>
                                            <Text
                                                style={styles.stepCommit}
                                                onPress={() => Linking.openURL(REPO_COMMIT_URL + m.commit)} {...externalLinkProps(REPO_COMMIT_URL + m.commit)}
                                                accessibilityRole="link"
                                                accessibilityLabel={t('roadmap.commitLabel', { commit: m.commit })}
                                            >
                                                {m.commit}
                                            </Text>
                                        </View>
                                    </>
                                )))}
                            </View>
                        );
                    })}
                </View>

                {shownIssues.length > 0 && (
                    <View style={styles.issues}>
                        <Text style={styles.sectionLabel} accessibilityRole="header">{t('roadmap.issuesTitle')}</Text>
                        {shownIssues.slice(0, ISSUES_SHOWN).map((issue) => {
                            const KindIcon = issue.kind === 'bug' ? Bug : Lightbulb;
                            return (
                                <Pressable
                                    key={issue.number}
                                    style={styles.issueRow}
                                    onPress={() => Linking.openURL(issue.url)} {...externalLinkProps(issue.url)}
                                    accessibilityRole="link"
                                    accessibilityLabel={t('roadmap.issueLabel', { number: issue.number, title: issue.title })}
                                >
                                    <KindIcon size={16} color={theme.accent} />
                                    <Text style={styles.issueTitle}>{issue.title}</Text>
                                </Pressable>
                            );
                        })}
                        {issues !== null && issues.length > ISSUES_SHOWN && (
                            <Pressable
                                style={styles.issueRow}
                                onPress={() => Linking.openURL(`${REPO_URL}/issues`)} {...externalLinkProps(`${REPO_URL}/issues`)}
                                accessibilityRole="link"
                            >
                                <GitHubLogo size={16} color={theme.iconPrimary} />
                                <Text style={styles.issuesAll}>{t('roadmap.issuesAll', { count: issues.length })}</Text>
                            </Pressable>
                        )}
                    </View>
                )}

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
