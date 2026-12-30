import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, Linking, StyleSheet, useWindowDimensions, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BookOpen, ChevronLeft, ChevronRight, ExternalLink, MapPin, Pause, Play, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { SiyerHorizontalTimeline } from '@/components/SiyerHorizontalTimeline';
import { SiyerMarker } from '@/components/SiyerMarker';
import { SnapSheet } from '@/components/SnapSheet';
import { RoseOrnament } from '@/components/Rose';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { LeafletMap, MAP_AVAILABLE, MapFit, MapMarker, MapPoint, MapTrail } from '@/components/LeafletMap';
import {
    SIYER_EVENTS, SIYER_PERIODS, SIYER_PLACES, SiyerEvent, SiyerPlaceId, SiyerVerse, siyerEventsOn, siyerPeriodSpan, tdvUrl,
} from '@/data/siyer';
import { getSurahNameByNumber } from '@/utils/surahName';
import { getTodayH } from '@/utils/hijriCalendar';
import { TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';
import { SHADOW } from '@msarinc/ui';
import { externalLinkProps, screenLinkProps } from '@/navigation/webLinks';
import { guideTarget } from '@/services/guide';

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

/** The journey: how long each event stays at 1×, and the speeds it cycles through */
const JOURNEY_STEP_MS = 4500;
const JOURNEY_SPEEDS = [1, 2, 4] as const;
/** How close the journey comes, so places a few streets apart don't zoom the map in and out */
const JOURNEY_MAX_ZOOM = 10;

/** From this width the map and the reading pane sit side by side; below it the text rides in a sheet over the map */
const WIDE_FROM = 900;
/** The phone sheet's resting heights (index 0 is its header alone): most of the screen for reading, or nearly all of it */
const SHEET_HALF = 1;
const SHEET_FULL = 2;
/** The share of the map area the half-open sheet takes, and the strip of map the fully open one leaves */
const SHEET_HALF_SHARE = 0.62;
/** Playing a journey, the sheet takes more, as the text is read while the map moves on its own */
const SHEET_HALF_SHARE_JOURNEY = 0.7;
const SHEET_FULL_GAP = 64;
/** The sheet's handle above its header: sheetHandle's margin and height plus the space under it */
const SHEET_HANDLE = SPACING.sm + 4 + SPACING.xs;
/** Scrolling the text this far in a half-open sheet opens it the rest of the way */
const SHEET_OPEN_ON_SCROLL = 24;

type ViewMode = 'vertical' | 'horizontal' | 'map';
/** A journey through the events on the map: where it started (the trail runs from there) and whether it is moving */
interface Journey {
    start: number;
    playing: boolean;
}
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
    const wide = useWindowDimensions().width >= WIDE_FROM;
    const { goToSurahVerse } = useNavigationHelpers();
    const lang: 'tr' | 'en' = i18n.language === 'en' ? 'en' : 'tr';
    const months = t('hijriCalendar.months', { returnObjects: true }) as string[];

    const target = route?.params?.eventId;
    const [open, setOpen] = useState<Set<string>>(() => new Set(target ? [target] : []));
    const scroll = useRef<ScrollView>(null);
    const detailScroll = useRef<ScrollView>(null);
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

    const [journey, setJourney] = useState<Journey | null>(null);
    const [speedIndex, setSpeedIndex] = useState(0);
    const speed = JOURNEY_SPEEDS[speedIndex];
    const stepMs = JOURNEY_STEP_MS / speed;
    // The flight and the trail's new leg take half a step, so the event rests in view for the other half
    const flight = Math.min(1.4, stepMs / 2000);
    const journeyStart = journey?.start;

    // Phones: the map fills the screen and the chosen event's text rides over it in a sheet
    const [area, setArea] = useState(0);
    const [sheetHeader, setSheetHeader] = useState(96);
    const [sheetIndex, setSheetIndex] = useState(SHEET_HALF);
    const playing = !!journey;
    const sheetHeights = useMemo(() => {
        const peek = SHEET_HANDLE + sheetHeader;
        const full = Math.max(peek, area - SHEET_FULL_GAP);
        return [peek, Math.min(full, Math.max(peek + 120, Math.round(area * (playing ? SHEET_HALF_SHARE_JOURNEY : SHEET_HALF_SHARE)))), full];
    }, [area, sheetHeader, playing]);

    // The places the journey has passed through, in order; regions have no point to draw through
    const trailPoints = useMemo<MapPoint[] | null>(() => {
        if (journeyStart === undefined) return null;
        const points: MapPoint[] = [];
        for (let i = journeyStart; i <= selectedIndex; i++) {
            const place = SIYER_PLACES[SIYER_EVENTS[i].at];
            const last = points[points.length - 1];
            if (place.area || (last && last.lat === place.lat && last.lng === place.lng)) continue;
            points.push({ lat: place.lat, lng: place.lng });
        }
        return points;
    }, [journeyStart, selectedIndex]);
    const trail = useMemo<MapTrail | undefined>(
        () => (trailPoints ? { points: trailPoints, duration: flight } : undefined),
        [trailPoints, flight],
    );

    const fit = useMemo<MapFit>(() => {
        const place = SIYER_PLACES[selected.at];
        // On a journey the map frames the last leg (and the event's own route) rather than zooming in on each place
        if (trailPoints && !place.area) {
            const legs = [...trailPoints.slice(-2), ...path];
            return { points: legs.length ? legs : [place], maxZoom: Math.min(place.zoom, JOURNEY_MAX_ZOOM), duration: flight };
        }
        if (path.length > 1) return { points: path, maxZoom: 10 };
        return { points: [place], maxZoom: place.zoom, duration: trailPoints ? flight : undefined };
    }, [path, selected.at, trailPoints, flight]);

    // Playing, the journey moves on one event per step and stops at the last
    useEffect(() => {
        if (!journey?.playing) return;
        const timer = setTimeout(() => {
            const next = SIYER_EVENTS[selectedIndex + 1];
            if (next) setSelectedId(next.id);
            else setJourney(prev => prev && { ...prev, playing: false });
        }, stepMs);
        return () => clearTimeout(timer);
    }, [journey?.playing, selectedIndex, stepMs]);

    // Picking an event before the journey's start moves the start back, so the trail still leads to it
    useEffect(() => {
        if (journeyStart !== undefined && selectedIndex < journeyStart) setJourney(prev => prev && { ...prev, start: selectedIndex });
    }, [journeyStart, selectedIndex]);

    const togglePlay = () => {
        if (journey?.playing) {
            setJourney({ ...journey, playing: false });
            return;
        }
        // The sheet stays half open while it plays, so the text can be read as the events change
        setSheetIndex(SHEET_HALF);
        // From the last event the journey starts over from the first
        const atEnd = selectedIndex === SIYER_EVENTS.length - 1;
        if (atEnd) setSelectedId(SIYER_EVENTS[0].id);
        setJourney({ start: atEnd ? 0 : journey?.start ?? selectedIndex, playing: true });
    };

    // Each event's page opens at its top, not where the previous one was left scrolled
    useEffect(() => {
        detailScroll.current?.scrollTo({ y: 0, animated: false });
    }, [selectedId]);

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

    const endJourney = () => {
        setJourney(null);
        setSheetIndex(SHEET_HALF);
    };

    // Reading on in a half-open sheet opens it the rest of the way, the map giving way to the text
    const onDetailScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
        if (sheetIndex === SHEET_HALF && !journey?.playing && e.nativeEvent.contentOffset.y > SHEET_OPEN_ON_SCROLL) setSheetIndex(SHEET_FULL);
    };

    const changeMode = (next: ViewMode) => {
        setMode(next);
        endJourney();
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

    // A new event asked for while the screen is mounted (the first one is handled by the initial state and layout above)
    const shownTarget = useRef(target);
    useEffect(() => {
        scrolled.current = false;
        if (!target || target === shownTarget.current) return;
        shownTarget.current = target;
        const event = SIYER_EVENTS.find(e => e.id === target);
        if (event) show(event);
        // eslint-disable-next-line react-hooks/exhaustive-deps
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
    const verseLabel = (verse: SiyerVerse) => t('siyer.verseRef', {
        surah: getSurahNameByNumber(t, verse.surah),
        verse: verse.to ? `${verse.verse}–${verse.to}` : verse.verse,
    });

    // Place and Hijri date under the title, the text (two lines while closed) and, open, the related verses and the source link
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
                {expanded && !!event.verses?.length && (
                    <View style={styles.verses}>
                        {event.verses.map(verse => (
                            <TouchableOpacity
                                key={`${verse.surah}:${verse.verse}`}
                                style={styles.link}
                                onPress={() => goToSurahVerse(verse.surah, verse.verse - 1)}
                                {...screenLinkProps}
                                accessibilityRole="link"
                                accessibilityLabel={t('siyer.openVerse', { verse: verseLabel(verse) })}
                            >
                                <BookOpen size={14} color={theme.primary} />
                                <Text style={styles.sourceText}>{verseLabel(verse)}</Text>
                            </TouchableOpacity>
                        ))}
                    </View>
                )}
                {expanded && (
                    <TouchableOpacity style={[styles.link, styles.source]} onPress={() => Linking.openURL(tdvUrl(event))} {...externalLinkProps(tdvUrl(event))} accessibilityRole="link">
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
                    ref={event.id === SIYER_EVENTS[0].id ? guideTarget('siyer-event') : undefined}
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

    const stepper = (
        <View ref={guideTarget('siyer-stepper')} collapsable={false} style={[common.row, styles.stepper]}>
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
    );

    // The chosen event's heading: on wide screens its year is the largest thing on the page; on phones year and period
    // share a line so the text below gets the room
    const detailHeader = (compact: boolean) => compact ? (
        <>
            <View style={common.rowBetween}>
                <View style={styles.compactYearRow}>
                    <Text style={styles.compactYear} numberOfLines={1}>{yearLabel(selected)}</Text>
                    <Text style={styles.compactPeriod} numberOfLines={2}>{t(`siyer.periods.${selected.period}`)}</Text>
                </View>
                {stepper}
            </View>
            <Text style={styles.compactTitle}>{selected.title[lang]}</Text>
        </>
    ) : (
        <>
            <Text style={styles.detailPeriod}>{t(`siyer.periods.${selected.period}`)}</Text>
            <View style={common.rowBetween}>
                <Text style={styles.detailYear}>{yearLabel(selected)}</Text>
                {stepper}
            </View>
            <Text style={styles.detailTitle}>{selected.title[lang]}</Text>
        </>
    );

    // Horizontal mode and the wide map: the chosen event set as a page under the timeline or beside the map
    const detailPage = (compact: boolean) => (
        <ScrollView ref={detailScroll} contentContainerStyle={[common.listContent, styles.content, styles.reading]}>
            {detailHeader(compact)}
            {eventDetails(selected, true)}
        </ScrollView>
    );

    const timeline = (variant: 'full' | 'compact' | 'strip') => (
        <SiyerHorizontalTimeline
            events={SIYER_EVENTS}
            selectedId={selected.id}
            onSelect={event => setSelectedId(event.id)}
            yearLabel={yearLabel}
            periodLabel={period => t(`siyer.periods.${period}`)}
            title={event => event.title[lang]}
            variant={variant}
        />
    );

    const map = (
        <LeafletMap
            center={mapStart}
            zoom={mapStart.zoom}
            markers={markers}
            path={path}
            trail={trail}
            fit={fit}
            tint={isDarkMode ? 'night' : 'antique'}
            onMarkerPress={id => pickPlace(id as SiyerPlaceId)}
            style={StyleSheet.absoluteFill}
        />
    );

    // The journey's controls: play in ink green, speed and end beside it while it runs
    const player = (
        <View style={styles.player}>
            <TouchableOpacity
                ref={guideTarget('siyer-play')}
                style={styles.playButton}
                onPress={togglePlay}
                accessibilityRole="button"
                accessibilityLabel={t(journey?.playing ? 'siyer.pause' : 'siyer.play')}
            >
                {journey?.playing
                    ? <Pause size={20} color={theme.headerText} fill={theme.headerText} />
                    : <Play size={20} color={theme.headerText} fill={theme.headerText} />}
            </TouchableOpacity>
            {journey && (
                <>
                    <TouchableOpacity
                        style={styles.playerButton}
                        onPress={() => setSpeedIndex(i => (i + 1) % JOURNEY_SPEEDS.length)}
                        accessibilityRole="button"
                        accessibilityLabel={t('siyer.speed', { speed })}
                    >
                        <Text style={styles.speed}>{t('siyer.speedValue', { speed })}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={styles.playerButton}
                        onPress={endJourney}
                        accessibilityRole="button"
                        accessibilityLabel={t('siyer.endJourney')}
                    >
                        <X size={20} color={theme.textSecondary} />
                    </TouchableOpacity>
                </>
            )}
        </View>
    );

    // Wide: the map on the left (the journey's timeline under it), the reading pane on the right
    const wideMap = () => (
        <View style={[common.flex1, styles.split]}>
            <View style={common.flex1}>
                <View style={common.flex1}>
                    {map}
                    {player}
                    {viewSwitch}
                </View>
                {journey && timeline('full')}
            </View>
            <View style={styles.pane}>{detailPage(false)}</View>
        </View>
    );

    // Phone: the map fills the screen above the sheet's resting height, the event's text in a sheet over it
    const phoneMap = () => {
        const sheetTop = sheetHeights[Math.min(sheetIndex, sheetHeights.length - 1)];
        return (
            <View style={common.flex1} onLayout={e => setArea(Math.round(e.nativeEvent.layout.height))}>
                {/* Mounted once the area is measured, so Leaflet never starts in a 0 px box and jumps */}
                {area > 0 && <View style={[styles.phoneMap, { height: Math.max(0, area - sheetTop + RADIUS.lg) }]}>{map}</View>}
                {area > 0 && (
                    <SnapSheet
                        heights={sheetHeights}
                        index={sheetIndex}
                        onIndexChange={setSheetIndex}
                        // Fully open, the sheet leaves only a strip of map, too little for the controls unless a journey is on
                        above={sheetIndex === SHEET_FULL && !journey ? undefined : player}
                        header={(
                            <View onLayout={e => {
                                // Ignore sub-pixel jitter so the map above is not resized and redrawn for nothing
                                const h = Math.ceil(e.nativeEvent.layout.height);
                                setSheetHeader(prev => (Math.abs(prev - h) > 2 ? h : prev));
                            }} style={styles.sheetHeader}>
                                {journey && (
                                    <View style={styles.progress}>
                                        <View style={styles.progressTrack}>
                                            <View style={[styles.progressFill, { width: `${(selectedIndex / Math.max(1, SIYER_EVENTS.length - 1)) * 100}%` }]} />
                                        </View>
                                    </View>
                                )}
                                <View style={styles.sheetHeading}>{detailHeader(true)}</View>
                            </View>
                        )}
                    >
                        <ScrollView
                            ref={detailScroll}
                            onScroll={onDetailScroll}
                            scrollEventThrottle={32}
                            contentContainerStyle={[styles.sheetBody, styles.reading]}
                        >
                            {eventDetails(selected, true)}
                        </ScrollView>
                    </SnapSheet>
                )}
            </View>
        );
    };

    // On a map the switch floats over it instead of making a bar of its own; on a wide screen it floats over the map pane only
    const floating = mode === 'map';
    const viewSwitch = (
        <View style={[styles.toolbar, floating && styles.toolbarFloating]} pointerEvents="box-none">
            <View ref={guideTarget('siyer-view')} collapsable={false} style={[common.segmented, floating && styles.segmentedFloating]} accessibilityRole="radiogroup">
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
            <View style={common.flex1}>
                {!(journey?.playing && !wide) && !(mode === 'map' && wide) && viewSwitch}

                {mode === 'map' ? (
                    wide ? wideMap() : phoneMap()
                ) : mode === 'horizontal' ? (
                    <>
                        {timeline(wide ? 'full' : 'compact')}
                        {detailPage(!wide)}
                    </>
                ) : (
                    <ScrollView ref={scroll} contentContainerStyle={[common.listContent, styles.content]}>
                        <RoseOrnament />
                        {today.length > 0 && (
                            <View ref={guideTarget('siyer-today')} collapsable={false} style={styles.today}>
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
            </View>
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
        toolbarFloating: {
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            zIndex: 10,
        },
        segmentedFloating: {
            ...SHADOW.md,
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
        // The related verses wrap side by side above the source link; each opens the verse in the reader
        verses: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            columnGap: SPACING.md,
            marginTop: SPACING.sm,
        },
        link: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.xs,
            alignSelf: 'flex-start',
            paddingVertical: SPACING.xs,
        },
        source: {
            marginTop: SPACING.sm,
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
        // A comfortable measure for the event's text, and the reading pane beside the map on wide screens
        reading: {
            maxWidth: 640,
        },
        split: {
            flexDirection: 'row',
        },
        pane: {
            width: 440,
            borderLeftWidth: 1,
            borderLeftColor: theme.border,
        },
        phoneMap: {
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
        },
        sheetHeader: {
            paddingBottom: SPACING.sm,
        },
        // The journey's progress on a phone: a thin track, the gilded part is how far it has come
        progress: {
            height: SPACING.md,
            justifyContent: 'center',
            paddingHorizontal: SPACING.lg,
        },
        progressTrack: {
            height: 3,
            borderRadius: 2,
            backgroundColor: theme.border,
            overflow: 'hidden',
        },
        progressFill: {
            height: 3,
            backgroundColor: theme.accent,
        },
        sheetHeading: {
            paddingHorizontal: SPACING.lg,
        },
        sheetBody: {
            width: '100%',
            alignSelf: 'center',
            paddingHorizontal: SPACING.lg,
            paddingBottom: SPACING.xl,
        },
        // Phones: year and period on one line beside the stepper, the title under them
        compactYearRow: {
            flex: 1,
            flexDirection: 'row',
            alignItems: 'baseline',
            gap: SPACING.sm,
            marginRight: SPACING.sm,
        },
        compactYear: {
            fontFamily: DISPLAY_BOLD,
            fontSize: 38,
            lineHeight: 44,
            color: theme.accent,
            flexShrink: 0,
        },
        compactPeriod: {
            ...common.smallText,
            fontWeight: '600',
            color: theme.textSecondary,
            flexShrink: 1,
        },
        compactTitle: {
            fontFamily: DISPLAY_BOLD,
            fontSize: 26,
            lineHeight: 30,
            color: theme.text,
            marginBottom: SPACING.xs,
        },
        // The journey's controls float on the map's lower corner, or on the phone sheet's upper edge
        player: {
            position: 'absolute',
            left: SPACING.md,
            bottom: SPACING.md,
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.xs,
            padding: SPACING.xs,
            borderRadius: RADIUS.pill,
            borderWidth: 1,
            borderColor: theme.border,
            backgroundColor: theme.cardBackground,
        },
        playButton: {
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: theme.primary,
            alignItems: 'center',
            justifyContent: 'center',
        },
        playerButton: {
            minWidth: 44,
            height: 44,
            borderRadius: 22,
            alignItems: 'center',
            justifyContent: 'center',
        },
        speed: {
            fontFamily: DISPLAY_BOLD,
            fontSize: 20,
            lineHeight: 24,
            color: theme.accent,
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
