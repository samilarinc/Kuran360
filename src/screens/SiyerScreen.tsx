import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Linking, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ChevronLeft, ChevronRight, ExternalLink, MapPin } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { SiyerHorizontalTimeline } from '@/components/SiyerHorizontalTimeline';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { SIYER_EVENTS, SIYER_PERIODS, SiyerEvent, siyerEventsOn, tdvUrl } from '@/data/siyer';
import { getTodayH } from '@/utils/hijriCalendar';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';

interface SiyerScreenProps {
    navigation: any;
    route?: { params?: { eventId?: string } };
}

const DOT = 12;
const YEAR_COLUMN = 64;
const VIEW_MODE_KEY = 'siyer.viewMode';
/** Where the horizontal timeline starts when nothing else picks an event */
const DEFAULT_EVENT = 'birth';

type ViewMode = 'vertical' | 'horizontal';

/**
 * The Prophet's life as a timeline, period by period, from what led up to it to the four caliphs after it: a vertical
 * list whose events open in place, or a horizontal axis with the chosen event's text below it.
 */
export const SiyerScreen: React.FC<SiyerScreenProps> = ({ navigation, route }) => {
    const { t, i18n } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const lang: 'tr' | 'en' = i18n.language === 'en' ? 'en' : 'tr';
    const months = t('hijriCalendar.months', { returnObjects: true }) as string[];

    const target = route?.params?.eventId;
    const [open, setOpen] = useState<Set<string>>(() => new Set(target ? [target] : []));
    const scroll = useRef<ScrollView>(null);
    // Each event's place in its period's block, and where each period's block starts in the scroll content
    const eventTops = useRef<Record<string, number>>({});
    const sectionTops = useRef<Record<string, number>>({});
    const scrolled = useRef(false);

    const todayH = useMemo(() => getTodayH(), []);
    const today = useMemo(() => siyerEventsOn(todayH.m, todayH.d), [todayH]);

    const [mode, setMode] = useState<ViewMode>('vertical');
    const [selectedId, setSelectedId] = useState(target ?? today[0]?.id ?? DEFAULT_EVENT);
    const selectedIndex = Math.max(0, SIYER_EVENTS.findIndex(event => event.id === selectedId));
    const selected = SIYER_EVENTS[selectedIndex];

    useEffect(() => {
        AsyncStorage.getItem(VIEW_MODE_KEY).then(saved => {
            if (saved === 'horizontal' || saved === 'vertical') setMode(saved);
        }).catch(() => { });
    }, []);

    const changeMode = (next: ViewMode) => {
        setMode(next);
        AsyncStorage.setItem(VIEW_MODE_KEY, next).catch(() => { });
    };

    const step = (offset: number) => {
        const next = SIYER_EVENTS[selectedIndex + offset];
        if (next) setSelectedId(next.id);
    };

    const toggle = (id: string) =>
        setOpen(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });

    const offsetOf = (event: SiyerEvent) => {
        const section = sectionTops.current[event.period];
        const inSection = eventTops.current[event.id];
        return section === undefined || inSection === undefined ? undefined : section + inSection;
    };

    const scrollToEvent = (event: SiyerEvent, animated: boolean) => {
        const y = offsetOf(event);
        if (y !== undefined) scroll.current?.scrollTo({ y: Math.max(0, y - SPACING.lg), animated });
    };

    const show = (event: SiyerEvent) => {
        setSelectedId(event.id);
        setOpen(prev => new Set(prev).add(event.id));
        scrollToEvent(event, true);
    };

    // Opened from the Hijri calendar: scroll to the event once its period has been laid out
    const onSectionLayout = (period: string, y: number) => {
        sectionTops.current[period] = y;
        const event = SIYER_EVENTS.find(e => e.id === target);
        if (event && event.period === period && !scrolled.current && offsetOf(event) !== undefined) {
            scrolled.current = true;
            setTimeout(() => scrollToEvent(event, false), 0);
        }
    };

    useEffect(() => {
        scrolled.current = false;
    }, [target]);

    const yearLabel = (event: SiyerEvent) => {
        if (!event.year) return t('siyer.ancient');
        return event.approx ? t('siyer.approx', { year: event.year }) : event.year;
    };
    const hijriLabel = (event: SiyerEvent) => {
        const parts: string[] = [];
        if (event.hijriDay && event.hijriMonth) parts.push(`${event.hijriDay} ${months[event.hijriMonth - 1]}`);
        else if (event.hijriMonth) parts.push(months[event.hijriMonth - 1]);
        if (event.hijriYear) parts.push(t('siyer.hijriYear', { year: event.hijriYear }));
        return parts.join(' · ');
    };

    // Title, place and Hijri date, the text (two lines while closed) and, open, the source link
    const eventContent = (event: SiyerEvent, expanded: boolean) => {
        const hijri = hijriLabel(event);
        return (
            <>
                <Text style={styles.title}>{event.title[lang]}</Text>
                <View style={[common.row, styles.meta]}>
                    <MapPin size={12} color={theme.textSecondary} />
                    <Text style={common.smallText}>{event.place[lang]}</Text>
                    {!!hijri && <Text style={[common.smallText, styles.hijri]}>{hijri}</Text>}
                </View>
                <Text style={styles.body} numberOfLines={expanded ? undefined : 2}>{event.body[lang]}</Text>
                {expanded && (
                    <TouchableOpacity style={styles.source} onPress={() => Linking.openURL(tdvUrl(event))} accessibilityRole="link">
                        <ExternalLink size={14} color={theme.primary} />
                        <Text style={styles.sourceText}>{t('siyer.source')}</Text>
                    </TouchableOpacity>
                )}
            </>
        );
    };

    const renderEvent = (event: SiyerEvent, index: number, last: boolean) => {
        const expanded = open.has(event.id);
        return (
            <View
                key={event.id}
                style={styles.eventRow}
                onLayout={e => { eventTops.current[event.id] = e.nativeEvent.layout.y; }}
            >
                <View style={styles.yearColumn}>
                    <Text style={styles.year}>{yearLabel(event)}</Text>
                </View>
                <View style={styles.rail}>
                    <View style={[styles.line, index === 0 && styles.lineStart, last && styles.lineEnd]} />
                    <View style={[styles.dot, expanded && styles.dotOpen]} />
                </View>
                <TouchableOpacity
                    style={[common.sectionCardCompact, styles.card]}
                    onPress={() => toggle(event.id)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityState={{ expanded }}
                >
                    {eventContent(event, expanded)}
                </TouchableOpacity>
            </View>
        );
    };

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('siyer.title')}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />
            <View style={styles.toolbar}>
                <View style={common.segmented} accessibilityRole="radiogroup">
                    {(['vertical', 'horizontal'] as ViewMode[]).map(option => {
                        const active = mode === option;
                        return (
                            <TouchableOpacity
                                key={option}
                                style={[common.segment, active && common.segmentActive]}
                                onPress={() => changeMode(option)}
                                accessibilityRole="radio"
                                accessibilityState={{ selected: active }}
                            >
                                <Text style={[common.segmentText, active && common.segmentTextActive]}>{t(`siyer.view.${option}`)}</Text>
                                {active && <View style={common.segmentGilding} />}
                            </TouchableOpacity>
                        );
                    })}
                </View>
            </View>

            {mode === 'horizontal' ? (
                <>
                    <SiyerHorizontalTimeline
                        events={SIYER_EVENTS}
                        selectedId={selected.id}
                        onSelect={event => setSelectedId(event.id)}
                        yearLabel={yearLabel}
                        periodLabel={period => t(`siyer.periods.${period}`)}
                        title={event => event.title[lang]}
                    />
                    <ScrollView contentContainerStyle={[common.listContent, styles.content]}>
                        <View style={common.sectionCardCompact}>
                            <Text style={[styles.year, styles.detailYear]}>{yearLabel(selected)}</Text>
                            {eventContent(selected, true)}
                        </View>
                        <View style={[common.rowBetween, styles.stepper]}>
                            <AppButton
                                title={t('siyer.previous')}
                                onPress={() => step(-1)}
                                variant="outline"
                                size="small"
                                disabled={selectedIndex === 0}
                                icon={<ChevronLeft size={16} color={theme.primary} />}
                            />
                            <AppButton
                                title={t('siyer.next')}
                                onPress={() => step(1)}
                                variant="outline"
                                size="small"
                                disabled={selectedIndex === SIYER_EVENTS.length - 1}
                                icon={<ChevronRight size={16} color={theme.primary} />}
                                iconPosition="right"
                            />
                        </View>
                    </ScrollView>
                </>
            ) : (
            <ScrollView ref={scroll} contentContainerStyle={[common.listContent, styles.content]}>
                {today.length > 0 && (
                    <View style={[common.sectionCardCompact, styles.today]}>
                        <Text style={[common.sectionLabel, common.mbXs]}>{t('siyer.today')}</Text>
                        {today.map(event => (
                            <TouchableOpacity key={event.id} onPress={() => show(event)} accessibilityRole="button">
                                <Text style={common.textStrong}>{`${event.title[lang]} · ${yearLabel(event)}`}</Text>
                            </TouchableOpacity>
                        ))}
                    </View>
                )}

                {SIYER_PERIODS.map(period => {
                    const events = SIYER_EVENTS.filter(event => event.period === period);
                    return (
                        <View key={period} onLayout={e => onSectionLayout(period, e.nativeEvent.layout.y)}>
                            <Text style={styles.period}>{t(`siyer.periods.${period}`)}</Text>
                            {events.map((event, index) => renderEvent(event, index, index === events.length - 1))}
                        </View>
                    );
                })}
            </ScrollView>
            )}
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) =>
    StyleSheet.create({
        toolbar: {
            paddingHorizontal: SPACING.lg,
            paddingTop: SPACING.sm,
            width: '100%',
            maxWidth: 420,
            alignSelf: 'center',
        },
        detailYear: {
            textAlign: 'left',
            marginBottom: SPACING.xs,
        },
        stepper: {
            marginTop: SPACING.md,
        },
        content: {
            maxWidth: 760,
            width: '100%',
            alignSelf: 'center',
        },
        today: {
            marginBottom: SPACING.lg,
            borderColor: theme.accent,
        },
        period: {
            ...common.sectionLabel,
            marginTop: SPACING.md,
            marginBottom: SPACING.sm,
            marginLeft: YEAR_COLUMN + DOT + SPACING.md,
        },
        eventRow: {
            flexDirection: 'row',
        },
        yearColumn: {
            width: YEAR_COLUMN,
            paddingTop: SPACING.md,
            alignItems: 'flex-end',
            paddingRight: SPACING.sm,
        },
        year: {
            fontSize: FONT_SIZES.small + 1,
            fontWeight: '700',
            color: theme.accent,
            textAlign: 'right',
        },
        rail: {
            width: DOT + SPACING.sm,
            alignItems: 'center',
        },
        line: {
            position: 'absolute',
            top: 0,
            bottom: 0,
            width: 2,
            backgroundColor: theme.border,
        },
        lineStart: {
            top: SPACING.md + DOT / 2,
        },
        lineEnd: {
            bottom: undefined,
            height: SPACING.md + DOT / 2,
        },
        dot: {
            marginTop: SPACING.md + 2,
            width: DOT,
            height: DOT,
            borderRadius: DOT / 2,
            borderWidth: 2,
            borderColor: theme.accent,
            backgroundColor: theme.background,
        },
        dotOpen: {
            backgroundColor: theme.accent,
        },
        card: {
            flex: 1,
            marginLeft: SPACING.sm,
            marginBottom: SPACING.sm,
        },
        title: {
            ...common.textStrong,
            fontSize: FONT_SIZES.medium + 1,
            marginBottom: 2,
        },
        meta: {
            gap: SPACING.xs,
            flexWrap: 'wrap',
            marginBottom: SPACING.xs,
        },
        hijri: {
            color: theme.accent,
        },
        body: {
            ...common.mealText,
            fontSize: FONT_SIZES.translation,
            lineHeight: FONT_SIZES.translation * 1.55,
        },
        source: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.xs,
            marginTop: SPACING.sm,
            alignSelf: 'flex-start',
            paddingVertical: SPACING.xs,
            borderRadius: RADIUS.sm,
        },
        sourceText: {
            color: theme.primary,
            fontWeight: '600',
        },
    });
