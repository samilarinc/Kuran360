import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, PanResponder, Animated, Easing, Platform, LayoutChangeEvent, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';
import { HijriStarsBackground } from '@/components/HijriStarsBackground';
import { HijriBackgroundGlow } from '@/components/HijriBackgroundGlow';
import { HijriCarousel, RingArc } from '@/components/HijriCarousel';
import { HijriSideArrows, SIDE_ARROW_WIDTH } from '@/components/HijriSideArrows';
import { HijriHeaderPanel } from '@/components/HijriHeaderPanel';
import { HijriInfoPanel } from '@/components/HijriInfoPanel';
import { HijriTodayButton } from '@/components/HijriTodayButton';
import { HijriNotesModal } from '@/components/HijriNotesModal';
import { hijriNoteKey, NotesByDay } from '@/hooks/useHijriNotes';
import { siyerEventsOn } from '@/data/siyer';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { RADIUS, SPACING } from '@/theme';
import {
    MONTHS_AR, addHM, g2jd, getSpecialDay, h2jd, hMonthLen, hijriToDate, jd2h, moonPhase, phaseKey, specialDaysBetween,
} from '@/utils/hijriCalendar';
import { EMERALD, HijriPalette, LAPIS, RING_FONT, STARS, WEEKDAYS_AR, toArabicDigits } from '@/utils/hijriRing';
import { dateLocale, daysBetween } from '@/utils/hijriFormat';

interface HijriRingViewProps {
    year: number;
    month: number;
    day: number;
    today: { y: number; m: number; d: number };
    /** Today's local date (midnight); moves at midnight, so the banner and countdowns follow it */
    todayDate: Date;
    /** Changes when Diyanet's month starts are learned, so the ring redraws on them */
    calendarVersion: number;
    /** Home indicator height; the ring keeps clear of it */
    bottomInset: number;
    notes: NotesByDay;
    onSelectDay: (day: number) => void;
    /** Called once the carousel has turned to the next (1) or previous (-1) month */
    onMonthChange: (offset: 1 | -1) => void;
    onGoToday: () => void;
    /** Opens the Siyer timeline at an event that fell on the selected day */
    onOpenSiyer?: (eventId: string) => void;
    onAddNote: (key: string, text: string) => void;
    onDeleteNote: (key: string, id: string) => void;
}

/** Share of a drag across the width that turns the month */
const DRAG_COMMIT = 0.22;

const monthIndex = (y: number, m: number) => y * 12 + m - 1;
const toDateJD = (date: Date) => g2jd(date.getFullYear(), date.getMonth() + 1, date.getDate());

/**
 * The month as a ring of moons around the selected night's moon, on a starry night sky.
 * The ring turns so the selected day sits at the top; swiping turns the month like a carousel.
 */
export const HijriRingView: React.FC<HijriRingViewProps> = ({
    year, month, day, today, todayDate, calendarVersion, bottomInset, notes, onSelectDay, onMonthChange, onGoToday, onOpenSiyer, onAddNote, onDeleteNote,
}) => {
    const { isDarkMode } = useTheme();
    const { t, i18n } = useTranslation();
    const locale = dateLocale(i18n.language);
    const reduceMotion = useReduceMotion();
    const window = useWindowDimensions();
    // Unknown until the first layout; nothing but the sky is drawn before, so the ring never jumps into place
    const [measured, setMeasured] = useState<{ width: number; height: number } | null>(null);
    const size = measured ?? window;
    const [notesOpen, setNotesOpen] = useState(false);
    const [peekDay, setPeekDay] = useState<number | null>(null);
    const P = isDarkMode ? EMERALD : LAPIS;
    const s = useMemo(() => createStyles(P), [P]);

    const dragP = useRef(new Animated.Value(0)).current;
    const daysAnim = useRef(new Animated.Value(1)).current;
    const rotation = useRef(new Animated.Value(0)).current;
    const pulse = useRef(new Animated.Value(0)).current;
    const starAnims = useRef(STARS.map(() => new Animated.Value(1))).current;
    const busy = useRef(false);
    // The pan responder is created once, so it reads the latest props through this ref
    const live = useRef({ onMonthChange, width: size.width });
    live.current = { onMonthChange, width: size.width };

    useEffect(() => {
        if (reduceMotion) return;
        const loops = starAnims.map((a, i) =>
            Animated.loop(Animated.sequence([
                Animated.delay((i * 139) % 4200),
                Animated.timing(a, { toValue: 0.08, duration: 1600 + (i * 89) % 1800, useNativeDriver: true }),
                Animated.timing(a, { toValue: 1, duration: 1600 + (i * 97) % 1800, useNativeDriver: true }),
            ]))
        );
        loops.forEach(l => l.start());
        return () => loops.forEach(l => l.stop());
    }, [starAnims, reduceMotion]);

    // ── What is near: tonight's or today's special day, and the next one ──────
    const now = todayDate;
    const upcoming = useMemo(() => {
        const soon = specialDaysBetween(now, new Date(now.getFullYear(), now.getMonth() + 13, now.getDate()));
        const current = soon.find(s => daysBetween(now, s.def.night ? s.startDate : s.date) === 0);
        const next = soon.find(s => daysBetween(now, s.date) > 0 && s !== current);
        const withHijri = (s?: typeof soon[number]) => s && { ...s, hijri: jd2h(toDateJD(s.date)) };
        return { current: withHijri(current), next: withHijri(next) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [now, calendarVersion]);

    const banner = upcoming.current && t(upcoming.current.def.night ? 'hijriCalendar.tonight' : 'hijriCalendar.todayIs', {
        name: t(`specialDays.names.${upcoming.current.def.id}`),
    });
    const pulseDay = upcoming.current && upcoming.current.hijri[0] === year && upcoming.current.hijri[1] === month
        ? upcoming.current.hijri[2] : undefined;

    // ── Sizing, proportional to the shorter side ──────────────────────────────
    const { width, height } = size;
    // The ring lays out above the home indicator
    const usableH = height - bottomInset;
    const vmin = Math.min(width, usableH) / 100;
    const narrow = width < 560;
    const cx = width / 2;
    const len = hMonthLen(year, month);
    const fTitle = Math.max(22, Math.min(36, 3.8 * vmin));
    const fSub = Math.max(13, Math.min(17, 1.8 * vmin));
    const fSmall = Math.max(11, Math.min(13, 1.4 * vmin));
    const fDayNum = Math.max(30, Math.min(46, 4.2 * vmin));

    // Days stay big enough to read and tap on small phones; the ring grows to give each its room
    const glyphR = Math.max(11, Math.min(18, 2.15 * vmin));
    const pitchR = (len * glyphR * 2.25) / (2 * Math.PI);
    // Keeps clear of the side arrows
    const maxRingR = (width - 2 * SIDE_ARROW_WIDTH) / 2;
    const moonR = 14.5 * vmin;
    const fullRingR = Math.min(Math.max(30 * vmin, pitchR), maxRingR);

    // Wide landscape screens: the month and day panels flank the ring instead of sitting in the corners,
    // outside the neighbouring months' moons so the carousel stays as it is
    // (those moons sit about 37vmin from the centre at 0.76 scale, so they reach out to about 49vmin)
    const flankInner = Math.max(fullRingR + glyphR + 6, 49 * vmin) + SPACING.xl;
    // and inside the side arrows' strips
    const flankW = Math.min(280, cx - flankInner - SIDE_ARROW_WIDTH - SPACING.sm);
    const flank = width >= 1024 && width > usableH && flankW >= 200;
    // In the corners, the month (top left) and the day (top right) panels share the width with a gap, even on 360-wide phones
    const panelW = flank ? flankW : Math.min(Math.max(width * 0.32, 170), 250, (width - SPACING.md * 3) / 2);

    // The corner panels, measured: the ring and (on phones) the banner go below them.
    // Within a month and a size a panel only grows, so picking a special day doesn't make the ring bounce.
    const layoutKey = `${width}x${usableH}:${year}-${month}`;
    const panelLatest = useRef({ header: 0, info: 0 });
    const [panelH, setPanelH] = useState({ key: '', header: 0, info: 0 });
    const measurePanel = (which: 'header' | 'info') => (e: LayoutChangeEvent) => {
        const h = Math.ceil(e.nativeEvent.layout.height);
        panelLatest.current[which] = h;
        setPanelH(prev => prev.key === layoutKey
            ? (h > prev[which] ? { ...prev, [which]: h } : prev)
            : { key: layoutKey, ...panelLatest.current });
    };
    const panelsReady = panelH.header > 0 && panelH.info > 0;
    const panelsBottom = SPACING.md + Math.max(panelH.header, panelH.info);
    const [bannerBox, setBannerBox] = useState({ width: 0, height: 0 });
    const bannerH = bannerBox.height || fSub * 1.6;
    // Below the panels when the screen is too narrow to fit it between them
    const bannerGap = width - 2 * (panelW + SPACING.md) - 2 * SPACING.sm;
    const bannerUnderPanels = !flank && !!banner && (narrow || bannerBox.width > bannerGap);
    // Room for the Today and view buttons under the ring
    const bottomRow = 72;

    const placeRing = (r: number) => {
        const outer = r + glyphR + 6;
        const base = usableH * (narrow ? 0.48 : 0.5);
        const panelsOverRing = !flank && cx - outer < SPACING.md + panelW + SPACING.sm;
        const min = panelsOverRing || bannerUnderPanels
            ? panelsBottom + (bannerUnderPanels ? SPACING.sm + bannerH : 0) + SPACING.md + outer
            : 0;
        const max = usableH - bottomRow - outer;
        return { outer, cy: Math.min(Math.max(base, min), max), deficit: min - max };
    };
    let ringR = fullRingR;
    const fullSize = placeRing(ringR);
    // Too tall for the screen: the ring gives way first, down to the spacing its days need
    if (fullSize.deficit > 0) ringR = Math.max(Math.min(pitchR, maxRingR), ringR - fullSize.deficit / 2);
    const { outer: outerR, cy, deficit } = placeRing(ringR);
    // Last resort: the day panel's Siyer lines shorten to one line each (kept for this size, so it can't flip back and forth)
    const sizeKey = `${width}x${usableH}`;
    const [compactKey, setCompactKey] = useState('');
    const compactPanels = compactKey === sizeKey;
    useEffect(() => {
        if (panelsReady && deficit > 0 && !compactPanels) setCompactKey(sizeKey);
    }, [panelsReady, deficit, compactPanels, sizeKey]);
    // Flanking panels sit level with the ring's centre
    const headerPlacement = flank ? { left: cx - flankInner - panelW, top: cy - panelH.header / 2 } : undefined;
    const infoPlacement = flank ? { left: cx + flankInner, top: cy - panelH.info / 2 } : undefined;
    const bannerTop = bannerUnderPanels ? panelsBottom + SPACING.sm : cy - outerR - glyphR * 6 - fSub * 1.6;

    const isCurrentMonth = year === today.y && month === today.m;
    // Day 1 at the top; the ring's rotation then brings the selected day up
    const days = useMemo(() => Array.from({ length: len }, (_, i) => {
        const d = i + 1;
        const angle = (i / len) * 2 * Math.PI;
        const ph = moonPhase(h2jd(year, month, d));
        return {
            d,
            lx: ringR * Math.sin(angle),
            ly: -ringR * Math.cos(angle),
            shadowX: (ph.wax ? -1 : 1) * ph.illum * glyphR * 2,
            illum: ph.illum,
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }), [year, month, len, ringR, glyphR, calendarVersion]);

    // ── Ring rotation: the selected day turns to the top ──────────────────────
    const rotationDeg = useRef(0);
    const shownMonth = useRef(monthIndex(year, month));
    useEffect(() => {
        const target = -((day - 1) / len) * 360;
        const sameMonth = shownMonth.current === monthIndex(year, month);
        shownMonth.current = monthIndex(year, month);
        // Shortest way round, so day 29 → day 1 is one step, not a full turn back
        let delta = target - rotationDeg.current;
        delta -= Math.round(delta / 360) * 360;
        const next = rotationDeg.current + delta;
        rotationDeg.current = next;
        if (!sameMonth || reduceMotion) rotation.setValue(next);
        else Animated.timing(rotation, { toValue: next, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    }, [year, month, day, len, rotation, reduceMotion]);

    useEffect(() => {
        if (pulseDay === undefined || reduceMotion) return;
        const loop = Animated.loop(Animated.sequence([
            Animated.timing(pulse, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(pulse, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]));
        loop.start();
        return () => loop.stop();
    }, [pulseDay, pulse, reduceMotion]);

    // Gilded arc from today to the next special day, across the months in between
    const arc = useMemo((): RingArc | undefined => {
        const next = upcoming.next;
        if (!next) return undefined;
        const shown = monthIndex(year, month);
        const [ey, em, ed] = next.hijri;
        if (shown < monthIndex(today.y, today.m) || shown > monthIndex(ey, em)) return undefined;
        const endsHere = shown === monthIndex(ey, em);
        return {
            from: isCurrentMonth ? today.d : 1,
            to: endsHere ? ed : len,
            label: endsHere ? t('hijriCalendar.ringDaysLeft', { count: daysBetween(now, next.date) }) : undefined,
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [upcoming, year, month, today, isCurrentMonth, len, now, t, calendarVersion]);

    // ── Labels ────────────────────────────────────────────────────────────────
    const monthNames = t('hijriCalendar.months', { returnObjects: true }) as string[];
    const first = hijriToDate(year, month, 1);
    const last = hijriToDate(year, month, len);
    const gregRange = first.getMonth() === last.getMonth()
        ? first.toLocaleDateString(locale, { month: 'short', year: 'numeric' })
        : `${first.toLocaleDateString(locale, { month: 'short' })} – ${last.toLocaleDateString(locale, { month: 'short', year: 'numeric' })}`;
    const selDate = hijriToDate(year, month, day);
    const selPhase = moonPhase(h2jd(year, month, day));
    const special = getSpecialDay(year, month, day);
    const dayLabels = {
        weekdayLabel: WEEKDAYS_AR[selDate.getDay()],
        phaseLabel: t(`hijriCalendar.phases.${phaseKey(selPhase)}`),
        gregLabel: selDate.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }),
    };
    const noteKey = hijriNoteKey(year, month, day);
    const noteCount = notes[noteKey]?.length ?? 0;
    const nightStart = new Date(selDate.getFullYear(), selDate.getMonth(), selDate.getDate() - 1);

    const dayA11yLabel = (d: number) => {
        const daySpecial = getSpecialDay(year, month, d);
        const count = notes[hijriNoteKey(year, month, d)]?.length ?? 0;
        return [
            `${d} ${monthNames[month - 1]} ${year}, ${hijriToDate(year, month, d).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`,
            isCurrentMonth && d === today.d ? t('hijriCalendar.today') : undefined,
            daySpecial ? t(`specialDays.names.${daySpecial.id}`) : undefined,
            count ? t('hijriCalendar.noteCount', { count }) : undefined,
        ].filter(Boolean).join(', ');
    };

    const peek = peekDay !== null ? (() => {
        const date = hijriToDate(year, month, peekDay);
        const peekSpecial = getSpecialDay(year, month, peekDay);
        return {
            title: `${peekDay} ${monthNames[month - 1]} ${year}`,
            date: date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
            special: peekSpecial && t(`specialDays.names.${peekSpecial.id}`),
        };
    })() : null;

    // ── Navigation ────────────────────────────────────────────────────────────
    const fadeDaysIn = (done?: () => void) =>
        Animated.timing(daysAnim, { toValue: 1, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(done);

    const turn = (dir: 1 | -1) => {
        if (busy.current) return;
        if (reduceMotion) {
            dragP.setValue(0);
            live.current.onMonthChange(dir);
            return;
        }
        busy.current = true;
        Animated.parallel([
            Animated.timing(dragP, { toValue: dir, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
            Animated.timing(daysAnim, { toValue: 0, duration: 180, useNativeDriver: true }),
        ]).start(({ finished }) => {
            // Interrupted (e.g. the screen went away): put the ring back as it was, without turning the month
            if (!finished) {
                dragP.setValue(0);
                daysAnim.setValue(1);
                busy.current = false;
                return;
            }
            live.current.onMonthChange(dir);
            dragP.setValue(0);
            fadeDaysIn(() => { busy.current = false; });
        });
    };
    const turnRef = useRef(turn);
    turnRef.current = turn;

    const goToday = () => {
        if (busy.current) return;
        if (isCurrentMonth || reduceMotion) { onGoToday(); return; }
        Animated.timing(daysAnim, { toValue: 0, duration: 160, useNativeDriver: true }).start(() => {
            onGoToday();
            fadeDaysIn();
        });
    };

    const springBack = () => Animated.spring(dragP, { toValue: 0, tension: 160, friction: 16, useNativeDriver: true }).start();
    const progress = (dx: number) => Math.max(-1, Math.min(1, -dx / (live.current.width * 0.6)));

    const pan = useRef(PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.3,
        // A sideways drag closes the peek of a day held down before it
        onPanResponderGrant: () => setPeekDay(null),
        onPanResponderMove: (_, g) => { if (!busy.current) dragP.setValue(progress(g.dx)); },
        onPanResponderRelease: (_, g) => {
            if (busy.current) return;
            const p = progress(g.dx);
            if (p > DRAG_COMMIT) turnRef.current(1);
            else if (p < -DRAG_COMMIT) turnRef.current(-1);
            else springBack();
        },
        onPanResponderTerminate: () => { if (!busy.current) springBack(); },
    })).current;

    // A second tap on the selected day opens its notes
    const onDayPress = (d: number) => {
        if (d === day) setNotesOpen(true);
        else onSelectDay(d);
    };

    const onLayout = (e: LayoutChangeEvent) => {
        const { width: w, height: h } = e.nativeEvent.layout;
        if (!measured || w !== measured.width || h !== measured.height) setMeasured({ width: w, height: h });
    };

    if (!measured) return <View style={s.root} onLayout={onLayout} />;

    return (
        <View
            style={s.root}
            onLayout={onLayout}
            {...pan.panHandlers}
        >
            <HijriStarsBackground P={P} width={width} height={height} starAnims={starAnims} />
            {banner && panelsReady && (
                <View
                    pointerEvents="none"
                    accessibilityLiveRegion="polite"
                    style={[s.banner, { top: bannerTop }]}
                    onLayout={e => {
                        const h = Math.ceil(e.nativeEvent.layout.height);
                        if (h !== bannerBox.height) setBannerBox(prev => ({ ...prev, height: h }));
                    }}
                >
                    <Text
                        style={[s.bannerText, { fontSize: fSub }]}
                        onLayout={e => {
                            const w = Math.ceil(e.nativeEvent.layout.width);
                            if (w !== bannerBox.width) setBannerBox(prev => ({ ...prev, width: w }));
                        }}
                    >{banner}</Text>
                </View>
            )}

            {/* The ring waits for the panels' size, so it appears in place instead of jumping */}
            {panelsReady && (
                <>
                    <HijriBackgroundGlow P={P} cx={cx} cy={cy} height={height} ringR={ringR} />
                    <HijriCarousel
                        P={P}
                        dragP={dragP}
                        daysAnim={daysAnim}
                        cx={cx}
                        cy={cy}
                        outerR={outerR}
                        ringR={ringR}
                        moonR={moonR}
                        glyphR={glyphR}
                        vmin={vmin}
                        days={days}
                        selPh={selPhase}
                        sidePhase={offset => {
                            const [y, m] = addHM(year, month, offset);
                            return moonPhase(h2jd(y, m, Math.min(15, hMonthLen(y, m))));
                        }}
                        selDay={day}
                        isDayToday={d => isCurrentMonth && d === today.d}
                        hasEvent={d => !!getSpecialDay(year, month, d)}
                        hasNote={d => !!notes[hijriNoteKey(year, month, d)]?.length}
                        dayA11yLabel={dayA11yLabel}
                        rotation={rotation}
                        arc={arc}
                        pulseDay={pulseDay}
                        pulse={pulse}
                        onDayPress={onDayPress}
                        onDayLongPress={setPeekDay}
                        onDayPressOut={() => setPeekDay(null)}
                    />

                    <HijriSideArrows P={P} cy={cy} ringR={ringR} onPrev={() => turn(-1)} onNext={() => turn(1)} />
                </>
            )}

            <HijriHeaderPanel
                P={P}
                width={panelW}
                monthAr={MONTHS_AR[month - 1]}
                monthLabel={monthNames[month - 1]}
                yearLabel={`${toArabicDigits(year)} هـ`}
                gregRange={gregRange}
                fTitle={fTitle}
                fSub={fSub}
                fSmall={fSmall}
                onLayout={measurePanel('header')}
                placement={headerPlacement}
            />

            <HijriInfoPanel
                P={P}
                width={panelW}
                dayLabel={toArabicDigits(day)}
                monthLabel={`${MONTHS_AR[month - 1]} ${toArabicDigits(year)} هـ`}
                eventName={special && t(`specialDays.names.${special.id}`)}
                eventDetail={special?.night
                    ? t('hijriCalendar.nightStarts', { date: nightStart.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' }) })
                    : undefined}
                siyerEvents={siyerEventsOn(month, day).map(event => ({ id: event.id, label: [event.title[i18n.language === 'en' ? 'en' : 'tr'], event.year].filter(Boolean).join(' · ') }))}
                onOpenSiyer={onOpenSiyer}
                notesLabel={noteCount ? t('hijriCalendar.noteCount', { count: noteCount }) : t('hijriCalendar.addNote')}
                onOpenNotes={() => setNotesOpen(true)}
                compact={compactPanels}
                onLayout={measurePanel('info')}
                placement={infoPlacement}
                fDayNum={fDayNum}
                fSub={fSub}
                fSmall={fSmall}
                {...dayLabels}
            />

            {peek && (
                <View pointerEvents="none" style={[s.peekWrap, { top: cy + outerR + glyphR * 3 }]}>
                    <View style={s.peek}>
                        <Text style={[s.peekTitle, { fontSize: fSub }]}>{peek.title}</Text>
                        <Text style={[s.peekLine, { fontSize: fSmall }]}>{peek.date}</Text>
                        {peek.special && <Text style={[s.peekLine, s.peekSpecial, { fontSize: fSmall }]}>{peek.special}</Text>}
                    </View>
                </View>
            )}

            {!(isCurrentMonth && day === today.d) && (
                <HijriTodayButton P={P} label={t('hijriCalendar.today')} accessibilityLabel={t('hijriCalendar.goToToday')} bottomInset={bottomInset} onPress={goToday} />
            )}

            <HijriNotesModal
                P={P}
                visible={notesOpen}
                height={height}
                narrow={narrow}
                dayLabel={toArabicDigits(day)}
                monthLabel={`${MONTHS_AR[month - 1]} ${toArabicDigits(year)} هـ`}
                {...dayLabels}
                notes={notes[noteKey] || []}
                onAddNote={text => onAddNote(noteKey, text)}
                onDeleteNote={id => onDeleteNote(noteKey, id)}
                onClose={() => setNotesOpen(false)}
            />
        </View>
    );
};

const createStyles = (P: HijriPalette) => StyleSheet.create({
    root: {
        flex: 1,
        overflow: 'hidden',
        backgroundColor: P.bg,
        ...(Platform.OS === 'web' ? ({ backgroundImage: P.bgRadial } as any) : {}),
    },
    // Above the corner panels when it sits under them on phones
    banner: { position: 'absolute', left: 0, right: 0, paddingHorizontal: SPACING.md, alignItems: 'center', zIndex: 11 },
    bannerText: { color: P.gold, fontFamily: RING_FONT.latinBold, textAlign: 'center' },
    peekWrap: { position: 'absolute', left: 24, right: 24, alignItems: 'center', zIndex: 12 },
    peek: {
        backgroundColor: P.panel,
        borderWidth: 1,
        borderColor: P.panelBorder,
        borderRadius: RADIUS.md,
        paddingVertical: SPACING.sm,
        paddingHorizontal: SPACING.md,
        alignItems: 'center',
        ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(8px)' } as any) : {}),
    },
    peekTitle: { color: P.gold, fontFamily: RING_FONT.latinBold },
    peekLine: { color: P.text, fontFamily: RING_FONT.latin, marginTop: 2 },
    peekSpecial: { color: P.gold },
});
