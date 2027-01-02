import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, AppState, LayoutChangeEvent, Platform, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { SunMoon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { MethodNotice } from '@/components/MethodNotice';
import { RuledChoiceStrip } from '@/components/RuledChoiceStrip';
import { ScrollView } from '@/components/Scrollable';
import { SunDate } from '@/components/SunDate';
import { SunScene } from '@/components/SunScene';
import { readoutShape } from '@/components/SunScene/Readout';
import { createSunClock } from '@/components/SunScene/sunClock';
import { ValueRow } from '@/components/ValueRow';
import { CommonStyles, useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { PrayerMethodId, PrayerName } from '@/data/prayerMethods';
import { usePrayerLocation } from '@/hooks/usePrayerLocation';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useUsedMethod } from '@/hooks/useUsedMethod';
import { screenLinkProps } from '@/navigation/webLinks';
import { guideTarget } from '@/services/guide';
import { PRAYER_KEYS, PrayerLocation } from '@/services/prayerTimes';
import { LIGHTS_OUT_COLORS, SPACING, TOUCH, Theme } from '@/theme';
import { formatLocationName } from '@/utils/placeNames';
import { describeRule, ruleText } from '@/utils/prayerRuleText';
import { shiftDay } from '@/utils/prayerCalc';
import type { CalendarDay } from '@/utils/solar';
import { makeSunDay, runningAt, sunDate, sunNow } from '@/utils/sunDay';
import { makeScene, nextMoment, toInstant, toMinute } from '@/utils/sunScene';
import { zoneClock } from '@/utils/timeZones';

const COLUMN_WIDTH = 760;
/** The sun moves with the real time in steps this far apart */
const STEP_MS = 20_000;
const SEEN_KEY = 'sun.v1';
/** A margin's minute in the list */
const MINUTE_WIDTH = 8;
/** A sun let go this close to a prayer time, in pixels, comes to rest on it */
const SNAP = 1.5;

type SceneView = PrayerName | 'day';

const sameDay = (a: CalendarDay, b: CalendarDay) => a.day === b.day && a.month === b.month && a.year === b.year;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

interface SunViewProps {
    location: PrayerLocation;
    method: PrayerMethodId;
    navigation: any;
}

const SunView: React.FC<SunViewProps> = ({ location, method, navigation }) => {
    const { theme, common } = useTheme();
    const { t, i18n } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const reduceMotion = useReduceMotion();
    const window = useWindowDimensions();
    const [width, setWidth] = useState(window.width);
    const scroll = useRef<any>(null);

    const present = () => sunNow(location.zone);
    const [date, setDate] = useState(() => sunDate(location, method, present()));
    /** The sun stands where it is now and goes on with the time */
    const [following, setFollowing] = useState(true);
    const [view, setView] = useState<SceneView>('day');
    /** The prayer time the scene has a close view of; it stays while the scene zooms out */
    const [focused, setFocused] = useState<PrayerName | null>(null);

    const day = useMemo(() => makeSunDay(location, method, location.asrFactor ?? null, date), [location, method, date]);
    const [clock] = useState(() => createSunClock(toMinute(day, present())));

    const fontScale = window.fontScale;
    const base = clamp(window.height * 0.6, 260, 580);
    const readout = readoutShape(width, base, fontScale);
    const height = Math.round(base + (readout.row ? 0 : Math.max(0, fontScale - 1) * 90));
    const scene = useMemo(
        () => makeScene(day, { width, height, top: readout.height + SPACING.sm }, focused),
        [day, width, height, readout.height, focused],
    );

    const glideMs = useCallback((ms: number) => (reduceMotion ? 0 : ms), [reduceMotion]);
    const travelMs = (minute: number) => glideMs(clamp(250 + Math.abs(minute - clock.get().minute) * 1.1, 300, 900));
    const minuteOf = (name: PrayerName) => {
        const moment = day.moments.find(found => found.name === name);
        return moment && toMinute(day, moment.at);
    };

    const zoomIn = (name: PrayerName) => {
        const minute = minuteOf(name);
        if (minute === undefined) return;
        const { zoom } = clock.get();
        clock.glide([{ minute, zoom, ms: travelMs(minute) }, { minute, zoom: 1, ms: glideMs(500) }]);
    };
    // The close view's tables come with the next render; only then can the scene move into it
    const awaited = useRef<PrayerName | null>(null);
    useEffect(() => {
        const name = awaited.current;
        if (!name || name !== focused) return;
        awaited.current = null;
        zoomIn(name);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [focused, scene]);

    const choose = (next: SceneView) => {
        setView(next);
        setFollowing(false);
        const { minute, zoom } = clock.get();
        if (next === 'day') {
            clock.glide([{ minute, zoom: 0, ms: glideMs(500) }]);
        } else if (next === focused) {
            zoomIn(next);
        } else {
            awaited.current = next;
            if (zoom > 0) clock.glide([{ minute, zoom: 0, ms: glideMs(350) }], () => setFocused(next));
            else setFocused(next);
        }
    };

    const leaveNow = useCallback(() => setFollowing(false), []);
    const seek = (minute: number) => {
        setFollowing(false);
        clock.glide([{ minute: clamp(minute, 0, scene.span - 0.01), zoom: clock.get().zoom, ms: travelMs(minute) }]);
    };
    const release = () => {
        const { minute, zoom } = clock.get();
        const shown = zoom > 0.5 && scene.focus ? scene.focus.to - scene.focus.from : scene.span;
        const near = day.moments.map(moment => toMinute(day, moment.at)).find(at => Math.abs(at - minute) < (SNAP * shown) / width);
        if (near !== undefined) clock.glide([{ minute: near, zoom, ms: glideMs(120) }]);
    };
    const step = (direction: 1 | -1) => {
        const next = nextMoment(day, clock.get().minute, direction);
        if (!next) return;
        if (view === 'day') seek(toMinute(day, next.at));
        else choose(next.name);
    };
    const nudge = (minutes: number) => {
        setFollowing(false);
        const [first, last] = view !== 'day' && scene.focus ? [scene.focus.from, scene.focus.to] : [0, scene.span];
        clock.set(clamp(Math.round(clock.get().minute) + minutes, first, last - 0.01));
    };

    const returning = useRef(false);
    const goToNow = () => {
        returning.current = false;
        const { minute, zoom } = clock.get();
        const now = toMinute(day, present());
        clock.glide([{ minute, zoom: 0, ms: zoom > 0 ? glideMs(350) : 0 }, { minute: now, zoom: 0, ms: travelMs(now) }], () => setFollowing(true));
    };
    const showNow = () => {
        const today = sunDate(location, method, present());
        setView('day');
        awaited.current = null;
        returning.current = true;
        if (sameDay(today, date)) goToNow();
        else setDate(today);
    };
    const changeDate = (next: CalendarDay) => {
        returning.current = false;
        setFollowing(false);
        setDate(next);
    };

    // Another day, place or method: the sun goes to the same prayer time there, or stays at its hour
    const shownDay = useRef(day);
    useEffect(() => {
        if (shownDay.current === day) return;
        shownDay.current = day;
        if (following) return;
        if (returning.current) {
            goToNow();
            return;
        }
        const at = view === 'day' ? undefined : day.moments.find(({ name }) => name === view)?.at;
        if (at !== undefined) clock.set(toMinute(day, at), 1);
        else {
            setView('day');
            clock.set(Math.min(clock.get().minute, scene.span - 0.01), 0);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [day]);

    useEffect(() => {
        if (!following) return;
        const move = () => {
            const now = sunNow(location.zone);
            const today = sunDate(location, method, now);
            if (sameDay(today, day.date)) clock.set(toMinute(day, now), 0);
            else setDate(today);
        };
        move();
        // With the minutes of the clock on the wall
        let timer: ReturnType<typeof setTimeout>;
        const wait = () => { timer = setTimeout(() => { move(); wait(); }, STEP_MS - (Date.now() % STEP_MS) + 50); };
        wait();
        const subscription = AppState.addEventListener('change', state => { if (state === 'active') move(); });
        return () => {
            clearTimeout(timer);
            subscription.remove();
        };
    }, [following, day, location, method, clock]);

    // The first time, the sun comes a little way to its place, which shows that it moves
    useEffect(() => {
        let cancelled = false;
        void Promise.all([AsyncStorage.getItem(SEEN_KEY), AccessibilityInfo.isReduceMotionEnabled()]).then(([seen, still]) => {
            if (seen || cancelled) return;
            void AsyncStorage.setItem(SEEN_KEY, '1');
            if (still) return;
            const { minute } = clock.get();
            clock.set(Math.max(0, minute - 150), 0);
            clock.glide([{ minute, zoom: 0, ms: 1600 }]);
        }).catch(() => { });
        return () => { cancelled = true; };
    }, [clock]);
    useEffect(() => () => clock.stop(), [clock]);

    // A light tap in the hand as a prayer time is passed
    const dragging = useRef(false);
    useEffect(() => {
        if (Platform.OS === 'web') return;
        let last = runningAt(day, toInstant(day, clock.get().minute));
        return clock.subscribe(() => {
            const running = runningAt(day, toInstant(day, clock.get().minute));
            if (running !== last && dragging.current) Haptics.selectionAsync().catch(() => { });
            last = running;
        });
    }, [clock, day]);

    const options = [
        { value: 'day' as SceneView, label: t('sun.wholeDay') },
        ...day.moments.map(({ name }) => ({ value: name as SceneView, label: t(`prayerTimesScreen.prayers.${name}`) })),
    ];
    const rows = PRAYER_KEYS.map(name => {
        const moment = day.moments.find(found => found.name === name);
        const rule = moment?.rule ?? day.absent.find(found => found.name === name)!.rule;
        const margin = moment?.margin ?? 0;
        return {
            name, moment, margin,
            text: margin === 0 ? describeRule(t, i18n.language, method, name, rule) : ruleText(t, i18n.language, rule),
        };
    });

    return (
        <ScrollView ref={scroll} contentContainerStyle={common.pbXl} onLayout={(event: LayoutChangeEvent) => setWidth(Math.round(event.nativeEvent.layout.width))}>
            <View ref={guideTarget('sun-scene')} collapsable={false}>
                <SunScene
                    clock={clock} day={day} scene={scene} method={method} readout={readout} veil={theme === LIGHTS_OUT_COLORS ? 0.12 : 0}
                    onDrag={() => { dragging.current = true; leaveNow(); }}
                    onRelease={() => { dragging.current = false; release(); }}
                    onSeek={seek} onStep={step} onNudge={nudge}
                />
            </View>
            <View style={styles.column}>
                <View ref={guideTarget('sun-events')} collapsable={false}>
                    <RuledChoiceStrip options={options} value={view} onChange={choose} accessibilityLabel={t('sun.times')} />
                </View>
                <View ref={guideTarget('sun-date')} collapsable={false} style={styles.dateRow}>
                    <SunDate date={date} short={width < 480} onChange={changeDate} onStep={days => changeDate(shiftDay(date, days))} />
                    <TouchableOpacity style={[styles.now, following && common.disabled]} disabled={following} onPress={showNow} accessibilityRole="button">
                        <Text style={common.groupHeaderAction}>{t('sun.now')}</Text>
                    </TouchableOpacity>
                </View>
                <MethodNotice chosen={location.method ?? 'diyanet'} used={method} />
                <View style={[common.groupCard, common.mbMd]}>
                    {rows.map(({ name, moment, margin, text }, i) => (
                        <TouchableOpacity
                            key={name}
                            style={[styles.row, i > 0 && common.listRowDivider]}
                            disabled={!moment}
                            onPress={() => {
                                scroll.current?.scrollTo({ y: 0, animated: !reduceMotion });
                                choose(name);
                            }}
                            accessibilityRole="button"
                        >
                            <View style={[styles.hue, { backgroundColor: theme.prayerColors[i] }]} />
                            <View style={common.flex1}>
                                <Text style={common.textStrong}>{t(`prayerTimesScreen.prayers.${name}`)}</Text>
                                <Text style={common.smallText}>{text}</Text>
                            </View>
                            {margin !== 0 && (
                                <View style={styles.margin}>
                                    <Text style={styles.marginText}>{t('sun.minutes', { minutes: Math.abs(margin) })}</Text>
                                    <View style={[styles.marginBar, { width: Math.min(96, Math.abs(margin) * MINUTE_WIDTH) }]} />
                                </View>
                            )}
                            <Text style={styles.time}>{moment ? zoneClock(location.zone, moment.at) : '–'}</Text>
                        </TouchableOpacity>
                    ))}
                </View>
                <View style={common.groupCard}>
                    <ValueRow
                        icon={SunMoon}
                        title={t('screenTitles.prayerMethod')}
                        note={t(`prayerMethods.names.${method}`)}
                        onPress={() => navigation.navigate('PrayerMethod')}
                        linkProps={screenLinkProps}
                    />
                </View>
            </View>
        </ScrollView>
    );
};

/** The sun over a day at the chosen place, and where in it each prayer time begins */
export const SunScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const location = usePrayerLocation();
    const method = useUsedMethod(location);
    return (
        <View style={common.container}>
            <AppHeader
                title={t('screenTitles.sun')}
                subtitle={formatLocationName(location)}
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />
            {method
                ? <SunView key={`${location.id} ${method}`} location={location} method={method} navigation={navigation} />
                : <ActivityIndicator style={common.pLg} color={theme.primary} />}
        </View>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    column: {
        width: '100%',
        maxWidth: COLUMN_WIDTH,
        alignSelf: 'center',
        paddingHorizontal: SPACING.md,
    },
    dateRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        columnGap: SPACING.sm,
        marginBottom: SPACING.md,
    },
    now: {
        minHeight: TOUCH.min,
        justifyContent: 'center',
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm + SPACING.xs,
        paddingHorizontal: SPACING.md,
        paddingVertical: SPACING.sm + 2,
    },
    hue: {
        width: 4,
        alignSelf: 'stretch',
    },
    margin: {
        alignItems: 'flex-end',
        gap: 3,
    },
    marginText: {
        ...common.smallText,
        fontWeight: '600',
        color: theme.accent,
    },
    marginBar: {
        height: 5,
        backgroundColor: theme.accent,
    },
    time: {
        ...common.textStrong,
        fontVariant: ['tabular-nums'],
    },
});
