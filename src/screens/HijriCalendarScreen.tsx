import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, PanResponder, StyleSheet, Animated, Easing, useWindowDimensions } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { CalendarDays, ChevronLeft, ChevronRight, Orbit } from 'lucide-react-native';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import type { CommonStyles } from '@/contexts/ThemeContext';
import { Theme, SPACING, RADIUS, FONT_SIZES, TOUCH } from '@/theme';
import { TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { HijriRingView } from '@/components/HijriRingView';
import { HijriMonthGrid } from '@/components/HijriMonthGrid';
import { HijriDayCard } from '@/components/HijriDayCard';
import { HijriSpecialDaysList } from '@/components/HijriSpecialDaysList';
import { SiyerDayLink } from '@/components/SiyerDayLink';
import { useHijriNotes, hijriNoteKey } from '@/hooks/useHijriNotes';
import { useToday } from '@/hooks/useToday';
import { useSettings } from '@/contexts/SettingsContext';
import { fetchPrayerTimes, findPrayerLocation } from '@/services/prayerTimes';
import { MONTHS_AR, addHM, getSpecialDay, getTodayH, hMonthLen, hijriToDate, monthStartsVersion } from '@/utils/hijriCalendar';
import { dateLocale } from '@/utils/hijriFormat';
import { EMERALD, LAPIS, RING_FONT } from '@/utils/hijriRing';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { guideTarget } from '@/services/guide';

type ViewMode = 'ring' | 'grid';
const VIEW_MODE_KEY = 'hijri-cal-view';

/** Horizontal drag that turns the month in the grid view */
const SWIPE_DISTANCE = 50;

export const HijriCalendarScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
    const { theme, isDarkMode, common } = useTheme();
    const insets = useSafeAreaInsets();
    const { width: windowWidth } = useWindowDimensions();
    // Wide screens: the grid on the left, the selected day beside it
    const wideGrid = windowWidth >= 900;
    const reduceMotion = useReduceMotion();
    const scrollRef = useRef<ScrollView>(null);
    const { t, i18n } = useTranslation();
    const styles = useThemedStyles(createStyles);
    // The ring view's own night palette, which the floating button takes on over it
    const ringPalette = isDarkMode ? EMERALD : LAPIS;
    const locale = dateLocale(i18n.language);
    const { settings } = useSettings();
    const { notes, addNote, deleteNote } = useHijriNotes();

    const [todayH, setTodayH] = useState(getTodayH);
    // Keeps the same object while the Hijri date is unchanged, so nothing re-renders for nothing
    const refreshTodayH = () => setTodayH(prev => {
        const next = getTodayH();
        return next.y === prev.y && next.m === prev.m && next.d === prev.d ? prev : next;
    });

    // Diyanet's month starts come with the prayer time data; once they load, the calendar is redrawn on them in place
    const [calendarVersion, setCalendarVersion] = useState(monthStartsVersion);
    const locationId = settings.prayerLocation?.id;
    useEffect(() => {
        fetchPrayerTimes(findPrayerLocation(locationId)).then(() => {
            refreshTodayH();
            setCalendarVersion(monthStartsVersion());
        }).catch(() => { });
    }, [locationId]);
    const today = useToday();
    // A new day moves today's Hijri date too
    useEffect(() => { refreshTodayH(); }, [today]);

    // Unknown until the saved choice is read, so grid users don't see the ring flash first
    const [mode, setMode] = useState<ViewMode | null>(null);
    // A toggle tapped before the read finishes wins over the saved choice
    const modeTouched = useRef(false);
    useEffect(() => {
        const apply = (saved: string | null) => {
            if (!modeTouched.current) setMode(saved === 'grid' ? 'grid' : 'ring');
        };
        AsyncStorage.getItem(VIEW_MODE_KEY).then(apply, () => apply(null));
    }, []);
    const toggleMode = () => {
        modeTouched.current = true;
        const next: ViewMode = mode === 'grid' ? 'ring' : 'grid';
        setMode(next);
        AsyncStorage.setItem(VIEW_MODE_KEY, next).catch(() => { });
    };

    // The shown month and selected day, shared by both views
    const [view, setView] = useState({ y: todayH.y, m: todayH.m, d: todayH.d });
    // Today may move by a day or two once Diyanet's month starts are known
    const shownToday = useRef(todayH);
    useEffect(() => {
        const was = shownToday.current;
        shownToday.current = todayH;
        setView(prev => (prev.y === was.y && prev.m === was.m && prev.d === was.d ? { ...todayH } : prev));
    }, [todayH]);
    const isCurrentMonth = view.y === todayH.y && view.m === todayH.m;
    const isToday = isCurrentMonth && view.d === todayH.d;

    const goMonth = (offset: number) => setView(prev => {
        const [y, m] = addHM(prev.y, prev.m, offset);
        const d = y === todayH.y && m === todayH.m ? todayH.d : Math.min(prev.d, hMonthLen(y, m));
        return { y, m, d };
    });
    const goToday = () => setView({ ...todayH });
    const selectDay = (d: number) => setView(prev => ({ ...prev, d }));

    const goMonthRef = useRef(goMonth);
    goMonthRef.current = goMonth;
    const swipe = useRef(PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderRelease: (_, g) => {
            if (g.dx <= -SWIPE_DISTANCE) goMonthRef.current(1);
            else if (g.dx >= SWIPE_DISTANCE) goMonthRef.current(-1);
        },
    })).current;

    // ── Motion: the grid slides in from the side the month came from; switching views fades ──
    const gridFade = useRef(new Animated.Value(1)).current;
    const gridShift = useRef(new Animated.Value(0)).current;
    const shownMonth = useRef(view.y * 12 + view.m);
    useLayoutEffect(() => {
        const index = view.y * 12 + view.m;
        const dir = Math.sign(index - shownMonth.current);
        shownMonth.current = index;
        if (!dir || reduceMotion) return;
        gridFade.setValue(0);
        gridShift.setValue(12 * dir);
        const timing = { duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: true };
        Animated.parallel([
            Animated.timing(gridFade, { toValue: 1, ...timing }),
            Animated.timing(gridShift, { toValue: 0, ...timing }),
        ]).start();
    }, [view.y, view.m, reduceMotion, gridFade, gridShift]);

    const viewFade = useRef(new Animated.Value(1)).current;
    const shownMode = useRef(mode);
    useLayoutEffect(() => {
        const was = shownMode.current;
        shownMode.current = mode;
        // Not on the first appearance: only a switch between the views fades
        if (!was || was === mode || reduceMotion) return;
        viewFade.setValue(0);
        Animated.timing(viewFade, { toValue: 1, duration: 200, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    }, [mode, reduceMotion, viewFade]);

    const months = t('hijriCalendar.months', { returnObjects: true }) as string[];
    const len = hMonthLen(view.y, view.m);
    const first = hijriToDate(view.y, view.m, 1);
    const last = hijriToDate(view.y, view.m, len);
    const gregRange = first.getMonth() === last.getMonth()
        ? first.toLocaleDateString(locale, { month: 'long', year: 'numeric' })
        : `${first.toLocaleDateString(locale, { month: 'long' })} – ${last.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}`;
    const noteKey = hijriNoteKey(view.y, view.m, view.d);

    // The month bar and the grid
    const gridPart = (
        <>
            <View ref={guideTarget('hijri-calendar-month')} collapsable={false} style={styles.monthBar}>
                <TouchableOpacity style={styles.arrow} onPress={() => goMonth(-1)} accessibilityRole="button" accessibilityLabel={t('hijriCalendar.previousMonth')}>
                    <ChevronLeft size={24} color={theme.accent} />
                </TouchableOpacity>
                <View style={styles.monthTitle}>
                    <Text style={styles.monthName} numberOfLines={1} adjustsFontSizeToFit>{`${months[view.m - 1]} ${view.y}`}</Text>
                    <Text style={styles.monthArabic}>{MONTHS_AR[view.m - 1]}</Text>
                    <Text style={styles.gregRange}>{gregRange}</Text>
                    {/* The slot keeps its height on today, so nothing below moves when it hides */}
                    <View
                        style={[styles.todaySlot, isToday && styles.todaySlotHidden]}
                        pointerEvents={isToday ? 'none' : 'auto'}
                        accessibilityElementsHidden={isToday}
                        importantForAccessibility={isToday ? 'no-hide-descendants' : 'auto'}
                    >
                        <AppButton title={t('hijriCalendar.goToToday')} onPress={goToday} variant="outline" shape="pill" size="small" />
                    </View>
                </View>
                <TouchableOpacity style={styles.arrow} onPress={() => goMonth(1)} accessibilityRole="button" accessibilityLabel={t('hijriCalendar.nextMonth')}>
                    <ChevronRight size={24} color={theme.accent} />
                </TouchableOpacity>
            </View>

            <Animated.View {...swipe.panHandlers} style={{ opacity: gridFade, transform: [{ translateX: gridShift }] }}>
                <HijriMonthGrid
                    calendarVersion={calendarVersion}
                    year={view.y}
                    month={view.m}
                    selectedDay={view.d}
                    todayDay={isCurrentMonth ? todayH.d : undefined}
                    noteCountOf={d => notes[hijriNoteKey(view.y, view.m, d)]?.length ?? 0}
                    onSelect={selectDay}
                />
            </Animated.View>
        </>
    );
    // The selected day and the year's special days
    const detailPart = (
        <>
            <View ref={guideTarget('hijri-calendar-day')} collapsable={false}>
                <HijriDayCard
                    key={noteKey}
                    year={view.y}
                    month={view.m}
                    day={view.d}
                    special={getSpecialDay(view.y, view.m, view.d)}
                    notes={notes[noteKey] || []}
                    onAddNote={text => addNote(noteKey, text)}
                    onDeleteNote={id => deleteNote(noteKey, id)}
                />
            </View>

            <SiyerDayLink hijriMonth={view.m} hijriDay={view.d} onOpen={eventId => navigation.navigate('Siyer', { eventId })} />

            <HijriSpecialDaysList
                year={view.y}
                calendarVersion={calendarVersion}
                today={today}
                onSelect={(m, d) => {
                    setView({ y: view.y, m, d });
                    // Up to the grid and the day card, which now show the picked day
                    scrollRef.current?.scrollTo({ y: 0, animated: !reduceMotion });
                }}
            />
        </>
    );

    const bottomPad = { paddingBottom: common.fabClearance.paddingBottom + insets.bottom };
    const ToggleIcon = mode === 'ring' ? CalendarDays : Orbit;

    return (
        <View style={styles.container}>
            <AppHeader
                title={t('hijriCalendar.title')}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
                // The ring's night sky runs up under the header; the grid keeps the normal one
                {...(mode === 'ring' ? { backgroundColor: ringPalette.bg, foregroundColor: ringPalette.text, statusBarStyle: 'light-content' as const } : {})}
            />

            <Animated.View style={[styles.viewArea, { opacity: viewFade }]}>
                {mode === 'ring' ? (
                    <HijriRingView
                        bottomInset={insets.bottom}
                        calendarVersion={calendarVersion}
                        todayDate={today}
                        year={view.y}
                        month={view.m}
                        day={view.d}
                        today={todayH}
                        notes={notes}
                        onSelectDay={selectDay}
                        onMonthChange={goMonth}
                        onGoToday={goToday}
                        onOpenSiyer={eventId => navigation.navigate('Siyer', { eventId })}
                        onAddNote={addNote}
                        onDeleteNote={deleteNote}
                    />
                ) : mode === 'grid' ? (
                    wideGrid ? (
                        <View style={styles.wideRow}>
                            <ScrollView style={styles.wideMaster} contentContainerStyle={[styles.wideColumn, bottomPad]}>
                                {gridPart}
                            </ScrollView>
                            <ScrollView ref={scrollRef} style={styles.wideDetail} contentContainerStyle={[styles.wideColumn, bottomPad]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
                                {detailPart}
                            </ScrollView>
                        </View>
                    ) : (
                        <ScrollView ref={scrollRef} contentContainerStyle={[styles.content, bottomPad]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
                            {gridPart}
                            {detailPart}
                        </ScrollView>
                    )
                ) : null}
            </Animated.View>

            {mode && <TouchableOpacity
                ref={guideTarget('hijri-calendar-mode')}
                style={[
                    styles.modeButton,
                    { bottom: SPACING.lg + insets.bottom },
                    mode === 'ring' && { backgroundColor: ringPalette.panel, borderColor: ringPalette.panelBorder },
                ]}
                onPress={toggleMode}
                accessibilityRole="button"
                accessibilityLabel={t(mode === 'ring' ? 'hijriCalendar.showGrid' : 'hijriCalendar.showRing')}
            >
                <ToggleIcon size={22} color={mode === 'ring' ? ringPalette.gold : theme.featuredIcon} />
            </TouchableOpacity>}
        </View>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    container: { ...common.container },
    viewArea: { flex: 1 },
    wideRow: { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: SPACING.xl, paddingHorizontal: SPACING.md },
    wideMaster: { flex: 1, maxWidth: 560 },
    wideDetail: { flex: 1, maxWidth: 420 },
    wideColumn: { paddingVertical: SPACING.md, gap: SPACING.md },
    content: {
        width: '100%',
        maxWidth: 560,
        alignSelf: 'center',
        padding: SPACING.md,
        gap: SPACING.md,
    },
    monthBar: { flexDirection: 'row', alignItems: 'center' },
    arrow: {
        width: TOUCH.min,
        height: TOUCH.min,
        borderRadius: RADIUS.xl,
        alignItems: 'center',
        justifyContent: 'center',
    },
    monthTitle: { flex: 1, alignItems: 'center' },
    monthName: {
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        fontSize: FONT_SIZES.xlarge,
        color: theme.text,
        textAlign: 'center',
    },
    // The ring's calligraphy, so both views name the month the same way
    monthArabic: {
        fontFamily: RING_FONT.calligraphy,
        fontSize: FONT_SIZES.large,
        color: theme.accent,
        writingDirection: 'rtl',
    },
    gregRange: { fontSize: FONT_SIZES.small, color: theme.textSecondary },
    todaySlot: { marginTop: SPACING.sm },
    todaySlotHidden: { opacity: 0 },
    modeButton: {
        position: 'absolute',
        right: SPACING.md,
        width: 48,
        height: 48,
        borderRadius: 24,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.featured,
        borderWidth: 1,
        borderColor: theme.featuredBorder,
        zIndex: 20,
    },
});
