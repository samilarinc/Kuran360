import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, Linking, StyleSheet } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ChevronLeft, ChevronRight, ExternalLink, MapPin } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { SiyerHorizontalTimeline } from '@/components/SiyerHorizontalTimeline';
import { SiyerMarker } from '@/components/SiyerMarker';
import { RoseOrnament } from '@/components/Rose';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { LeafletMap, MAP_AVAILABLE, MapFit, MapMarker } from '@/components/LeafletMap';
import {
    SIYER_EVENTS, SIYER_PERIODS, SIYER_PLACES, SiyerEvent, SiyerPlaceId, siyerEventsOn, siyerPeriodSpan, tdvUrl,
} from '@/data/siyer';
import { getTodayH } from '@/utils/hijriCalendar';
import { TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';

interface SiyerScreenProps {
    navigation: any;
    route?: { params?: { eventId?: string } };
}

/** Display serif for years and chapter headings; bundled in fixed weights, so never paired with fontWeight */
const DISPLAY = 'MarkaziText_400Regular';
const DISPLAY_BOLD = 'MarkaziText_700Bold';

const MARKER = 9;
const YEAR_COLUMN = 64;
const RAIL = 20;
const VIEW_MODE_KEY = 'siyer.viewMode';
/** Where the horizontal timeline starts when nothing else picks an event */
const DEFAULT_EVENT = 'birth';

type ViewMode = 'vertical' | 'horizontal' | 'map';
/** The map needs the WebView, which an older app build reached by an update may lack */
const VIEW_MODES: ViewMode[] = MAP_AVAILABLE ? ['vertical', 'horizontal', 'map'] : ['vertical', 'horizontal'];

/**
 * The Prophet's life as a timeline, period by period, from what led up to it to the four caliphs after it: a vertical
 * chronicle whose events open in place, a horizontal axis, or a map of where it happened, the last two with the chosen
 * event's text below them.
 */
export const SiyerScreen: React.FC<SiyerScreenProps> = ({ navigation, route }) => {
    const { t, i18n } = useTranslation();
    const { theme, common, isDarkMode } = useTheme();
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

    // One marker per place with events, the chosen event's place in gilding and other periods' places faded
    const markers = useMemo<MapMarker[]>(() => {
        const ids = [...new Set(SIYER_EVENTS.map(event => event.at))].filter(id => !SIYER_PLACES[id].area);
        return ids.map(id => {
            const place = SIYER_PLACES[id];
            return {
                id,
                lat: place.lat,
                lng: place.lng,
                label: place.name[lang],
                selected: id === selected.at,
                dim: !SIYER_EVENTS.some(event => event.at === id && event.period === selected.period),
            };
        });
    }, [selected.at, selected.period, lang]);
    const path = useMemo(() => (selected.route ?? []).map(id => SIYER_PLACES[id]), [selected.route]);
    const fit = useMemo<MapFit>(
        () => (path.length > 1 ? { points: path, maxZoom: 10 } : { points: [SIYER_PLACES[selected.at]], maxZoom: SIYER_PLACES[selected.at].zoom }),
        [path, selected.at],
    );

    // Where the map opens; later events fly there through fit, as a changing center would jump instead
    const [mapStart] = useState(() => SIYER_PLACES[selected.at]);

    // A marker opens its place's first event; pressed again it moves on to the place's next one
    const pickPlace = (id: SiyerPlaceId) => {
        const here = SIYER_EVENTS.filter(event => event.at === id);
        if (here.length === 0) return;
        const current = here.findIndex(event => event.id === selected.id);
        setSelectedId(here[(current + 1) % here.length].id);
    };

    useEffect(() => {
        AsyncStorage.getItem(VIEW_MODE_KEY).then(saved => {
            if (VIEW_MODES.includes(saved as ViewMode)) setMode(saved as ViewMode);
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
        return parts.join(', ');
    };

    // Place and Hijri date under the title, the text (two lines while closed) and, open, the source link
    const eventDetails = (event: SiyerEvent, expanded: boolean) => {
        const hijri = hijriLabel(event);
        return (
            <>
                <View style={[common.row, styles.meta]}>
                    <MapPin size={12} color={theme.textSecondary} />
                    <Text style={common.smallText}>{event.place[lang]}</Text>
                    {!!hijri && <Text style={styles.hijri}>{hijri}</Text>}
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

    // Several events in one year (622 has six) show the year once, on the first of them
    const renderEvent = (event: SiyerEvent, index: number, events: SiyerEvent[]) => {
        const expanded = open.has(event.id);
        const last = index === events.length - 1;
        const sameYear = index > 0 && events[index - 1].year === event.year && !!event.year;
        return (
            <View
                key={event.id}
                style={styles.eventRow}
                onLayout={e => { eventTops.current[event.id] = e.nativeEvent.layout.y; }}
            >
                <View style={styles.yearColumn}>
                    {!sameYear && (
                        <Text style={[styles.year, expanded && styles.yearOpen]} numberOfLines={2}>{yearLabel(event)}</Text>
                    )}
                </View>
                <View style={styles.rail}>
                    <View style={[styles.line, last && styles.lineEnd]} />
                    <View style={styles.marker}>
                        <SiyerMarker size={MARKER} filled={expanded} />
                    </View>
                </View>
                <TouchableOpacity
                    style={[styles.entry, expanded && styles.entryOpen]}
                    onPress={() => toggle(event.id)}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityState={{ expanded }}
                >
                    <Text style={styles.title}>{event.title[lang]}</Text>
                    {eventDetails(event, expanded)}
                </TouchableOpacity>
            </View>
        );
    };

    const chapter = (period: typeof SIYER_PERIODS[number]) => {
        const span = siyerPeriodSpan(period);
        return (
            <View style={styles.chapter}>
                {!!span && <Text style={styles.chapterSpan}>{span}</Text>}
                <Text style={styles.chapterTitle}>{t(`siyer.periods.${period}`)}</Text>
                <View style={styles.chapterRule} />
            </View>
        );
    };

    // Horizontal and map modes: the chosen event set as a page under the timeline or the map
    const detailPage = () => (
        <ScrollView contentContainerStyle={[common.listContent, styles.content]}>
            <Text style={styles.detailPeriod}>{t(`siyer.periods.${selected.period}`)}</Text>
            <View style={common.rowBetween}>
                <Text style={styles.detailYear}>{yearLabel(selected)}</Text>
                <View style={[common.row, styles.stepper]}>
                    {([[-1, ChevronLeft, 'previous'], [1, ChevronRight, 'next']] as const).map(([offset, Icon, label]) => {
                        const disabled = !SIYER_EVENTS[selectedIndex + offset];
                        return (
                            <TouchableOpacity
                                key={label}
                                style={[styles.stepButton, disabled && styles.stepButtonDisabled]}
                                onPress={() => step(offset)}
                                disabled={disabled}
                                accessibilityRole="button"
                                accessibilityLabel={t(`siyer.${label}`)}
                            >
                                <Icon size={22} color={theme.primary} />
                            </TouchableOpacity>
                        );
                    })}
                </View>
            </View>
            <Text style={styles.detailTitle}>{selected.title[lang]}</Text>
            {eventDetails(selected, true)}
        </ScrollView>
    );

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
                    {VIEW_MODES.map(option => {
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

            {mode === 'map' ? (
                <>
                    <LeafletMap
                        center={mapStart}
                        zoom={mapStart.zoom}
                        markers={markers}
                        path={path}
                        fit={fit}
                        tint={isDarkMode ? 'night' : 'antique'}
                        onMarkerPress={id => pickPlace(id as SiyerPlaceId)}
                        style={styles.map}
                    />
                    {detailPage()}
                </>
            ) : mode === 'horizontal' ? (
                <>
                    <SiyerHorizontalTimeline
                        events={SIYER_EVENTS}
                        selectedId={selected.id}
                        onSelect={event => setSelectedId(event.id)}
                        yearLabel={yearLabel}
                        periodLabel={period => t(`siyer.periods.${period}`)}
                        title={event => event.title[lang]}
                    />
                    {detailPage()}
                </>
            ) : (
                <ScrollView ref={scroll} contentContainerStyle={[common.listContent, styles.content]}>
                    <RoseOrnament />
                    {today.length > 0 && (
                        <View style={styles.today}>
                            <Text style={styles.todayLabel}>{t('siyer.today')}</Text>
                            {today.map(event => (
                                <TouchableOpacity
                                    key={event.id}
                                    style={styles.todayEvent}
                                    onPress={() => show(event)}
                                    accessibilityRole="button"
                                >
                                    <Text style={styles.todayYear}>{yearLabel(event)}</Text>
                                    <Text style={styles.todayTitle}>{event.title[lang]}</Text>
                                </TouchableOpacity>
                            ))}
                        </View>
                    )}

                    {SIYER_PERIODS.map(period => {
                        const events = SIYER_EVENTS.filter(event => event.period === period);
                        return (
                            <View key={period} onLayout={e => onSectionLayout(period, e.nativeEvent.layout.y)}>
                                {chapter(period)}
                                {events.map((event, index) => renderEvent(event, index, events))}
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
        content: {
            maxWidth: 720,
            width: '100%',
            alignSelf: 'center',
        },

        // Today: the one filled block on the page, ink green with gilded years
        today: {
            backgroundColor: theme.featured,
            borderColor: theme.featuredBorder,
            borderWidth: 1,
            borderRadius: RADIUS.lg,
            paddingHorizontal: SPACING.lg,
            paddingVertical: SPACING.md,
            marginBottom: SPACING.md,
        },
        todayLabel: {
            fontSize: FONT_SIZES.small,
            fontWeight: '600',
            color: theme.featuredMuted,
            marginBottom: SPACING.xs,
        },
        todayEvent: {
            flexDirection: 'row',
            alignItems: 'baseline',
            gap: SPACING.sm,
            paddingVertical: SPACING.xs,
        },
        todayYear: {
            fontFamily: DISPLAY_BOLD,
            fontSize: 22,
            color: theme.featuredIcon,
        },
        todayTitle: {
            flex: 1,
            fontFamily: DISPLAY_BOLD,
            fontSize: 24,
            lineHeight: 28,
            color: theme.featuredText,
        },

        // A period opens like a chapter: its years in gilding, its name set large, a short gilded rule
        chapter: {
            marginTop: SPACING.xl,
            marginBottom: SPACING.md,
            marginLeft: YEAR_COLUMN + RAIL + SPACING.sm,
        },
        chapterSpan: {
            fontFamily: DISPLAY,
            fontSize: 20,
            lineHeight: 22,
            color: theme.accent,
        },
        chapterTitle: {
            fontFamily: DISPLAY_BOLD,
            fontSize: 32,
            lineHeight: 36,
            color: theme.text,
        },
        chapterRule: {
            width: 40,
            height: 2,
            marginTop: SPACING.sm,
            backgroundColor: theme.accent,
        },

        eventRow: {
            flexDirection: 'row',
        },
        yearColumn: {
            width: YEAR_COLUMN,
            paddingTop: SPACING.sm,
            alignItems: 'flex-end',
        },
        year: {
            fontFamily: DISPLAY_BOLD,
            fontSize: 20,
            lineHeight: 24,
            color: theme.textSecondary,
            textAlign: 'right',
        },
        yearOpen: {
            color: theme.accent,
        },
        rail: {
            width: RAIL,
            alignItems: 'center',
        },
        line: {
            position: 'absolute',
            top: 0,
            bottom: 0,
            width: 1,
            backgroundColor: theme.accent + '66',
        },
        lineEnd: {
            bottom: undefined,
            height: SPACING.sm + 12,
        },
        marker: {
            marginTop: SPACING.sm + 7,
        },
        // Closed events sit on the page; an open one gets the card surface so it reads as lifted out
        entry: {
            flex: 1,
            marginLeft: SPACING.sm,
            marginBottom: SPACING.sm,
            paddingVertical: SPACING.sm,
            paddingHorizontal: SPACING.md,
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: 'transparent',
        },
        entryOpen: {
            backgroundColor: theme.cardBackground,
            borderColor: theme.border,
        },
        title: {
            fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
            fontSize: FONT_SIZES.translation + 1,
            lineHeight: (FONT_SIZES.translation + 1) * 1.35,
            color: theme.text,
            marginBottom: SPACING.xs,
        },
        meta: {
            gap: SPACING.xs,
            flexWrap: 'wrap',
            marginBottom: SPACING.xs,
        },
        hijri: {
            ...common.smallText,
            color: theme.accent,
            marginLeft: SPACING.xs,
        },
        body: {
            ...common.mealText,
            fontSize: FONT_SIZES.translation,
            lineHeight: FONT_SIZES.translation * 1.6,
        },
        source: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.xs,
            marginTop: SPACING.sm,
            alignSelf: 'flex-start',
            paddingVertical: SPACING.xs,
        },
        sourceText: {
            color: theme.primary,
            fontWeight: '600',
        },

        // Horizontal mode: the chosen event set as a page, its year the largest thing on it
        detailPeriod: {
            ...common.smallText,
            fontWeight: '600',
            color: theme.textSecondary,
            marginTop: SPACING.sm,
        },
        detailYear: {
            fontFamily: DISPLAY_BOLD,
            fontSize: 56,
            lineHeight: 60,
            color: theme.accent,
        },
        detailTitle: {
            fontFamily: DISPLAY_BOLD,
            fontSize: 30,
            lineHeight: 34,
            color: theme.text,
            marginBottom: SPACING.sm,
        },
        map: {
            height: '42%',
            minHeight: 240,
            borderBottomWidth: 1,
            borderBottomColor: theme.border,
        },
        // Previous and next beside the year, round so they read as paging rather than actions
        stepper: {
            gap: SPACING.sm,
        },
        stepButton: {
            width: 44,
            height: 44,
            borderRadius: 22,
            borderWidth: 1,
            borderColor: theme.border,
            backgroundColor: theme.cardBackground,
            alignItems: 'center',
            justifyContent: 'center',
        },
        stepButtonDisabled: {
            opacity: 0.35,
        },
    });
