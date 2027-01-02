import React, { useEffect, useRef, useState } from 'react';
import { Dimensions, GestureResponderEvent, PanResponder, PanResponderGestureState, Platform, StyleSheet, Text, View, ViewStyle } from 'react-native';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import type { PrayerMethodId } from '@/data/prayerMethods';
import { SPACING } from '@/theme';
import { SKY, sunAltitude } from '@/utils/sky';
import type { SunDay } from '@/utils/sunDay';
import { DAY_RADIUS, GROUND, MOSQUE, SILHOUETTE, SUN_RADIUS, SunScene as Scene, draggedMinute, toInstant } from '@/utils/sunScene';
import { DayBand } from './DayBand';
import { Driven } from './Driven';
import { Readout, ReadoutShape } from './Readout';
import { Lamps, Mosque } from './Mosque';
import { Sundial } from './Sundial';
import { SunHandle } from './SunHandle';
import { DARK_GILDING, GILDING, INK, PAPER } from './colors';
import type { SunClock } from './sunClock';

/** A gradient from top to bottom needs no more than this; it is stretched sideways, which saves a phone a picture of the whole sky */
const STRIP = 8;
const GLOW = 120;
/** Touches this close to a screen edge belong to the system's back gesture */
const EDGE_GUARD = 20;
const CLAIM_DISTANCE = 5;
const ANGLE_ROOM = 56;
const isWeb = Platform.OS === 'web';

const STARS = Array.from({ length: 70 }, (_, i) => {
    const scattered = (seed: number) => { const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return value - Math.floor(value); };
    return { x: scattered(i + 1), y: scattered(i + 101) * 0.86, r: 0.5 + scattered(i + 201) ** 3 * 1.3, light: 0.35 + scattered(i + 301) * 0.6 };
});

const SkyLayer: React.FC<{ index: number; width: number; height: number }> = React.memo(({ index, width, height }) => {
    const [, horizon, zenith] = SKY[index];
    return (
        <View style={{ position: 'absolute', left: (width - STRIP) / 2, width: STRIP, height, transform: [{ scaleX: (width + 2) / STRIP }] }}>
            <Svg width={STRIP} height={height}>
                <Defs>
                    <LinearGradient id={`sun-sky-${index}`} x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor={zenith} />
                        <Stop offset="1" stopColor={horizon} />
                    </LinearGradient>
                </Defs>
                <Rect width={STRIP} height={height} fill={`url(#sun-sky-${index})`} />
            </Svg>
        </View>
    );
});
SkyLayer.displayName = 'SkyLayer';

const Stars: React.FC<{ width: number; height: number }> = React.memo(({ width, height }) => (
    <Svg width={width} height={height}>
        {STARS.map((star, i) => <Circle key={i} cx={star.x * width} cy={star.y * height} r={star.r} fill="#FDF6DC" fillOpacity={star.light} />)}
    </Svg>
));
Stars.displayName = 'Stars';

const diamond = (x: number, y: number, r: number) => `M${x} ${y - r}L${x + r} ${y}L${x} ${y + r}L${x - r} ${y}Z`;

/** The sun's way over the day, with a gilded mark where each prayer time has the sun */
const DayPath: React.FC<{ scene: Scene; top: number; height: number; color: string; mark: string }> = React.memo(({ scene, top, height, color, mark }) => (
    <Svg width={scene.size.width} height={height}>
        <G transform={`translate(0 ${-top})`}>
            <Path d={scene.path} fill="none" stroke={color} strokeOpacity={0.5} strokeWidth={1.5} strokeDasharray="1 6" strokeLinecap="round" />
            {scene.marks.map(({ name, x, y }) => <Path key={name} d={diamond(x, y, 4)} fill={mark} />)}
        </G>
    </Svg>
));
DayPath.displayName = 'DayPath';

const FocusPath: React.FC<{ scene: Scene; top: number; height: number; color: string; mark: string }> = React.memo(({ scene, top, height, color, mark }) => {
    const { focus, size } = scene;
    if (!focus) return null;
    const { ring, level, path, moment } = focus;
    return (
        <Svg width={size.width} height={height}>
            <G transform={`translate(0 ${-top})`}>
                <Path d={path} fill="none" stroke={color} strokeOpacity={0.5} strokeWidth={1.5} strokeDasharray="1 7" strokeLinecap="round" />
                {level && <Line x1={0} x2={size.width} y1={level.y} y2={level.y} stroke={mark} strokeWidth={1.2} />}
                {moment.name === 'ogle' && <Line x1={size.width / 2} x2={size.width / 2} y1={size.top} y2={scene.horizonY} stroke={color} strokeOpacity={0.35} strokeWidth={1} />}
                <Circle cx={ring.x} cy={ring.y} r={ring.radius + 3} fill="none" stroke={mark} strokeWidth={1.6} />
            </G>
        </Svg>
    );
});
FocusPath.displayName = 'FocusPath';

/** At the scene's edge, over the line; under it and before its end where it is too short, out of the sun's way */
const anglePlace = (fromX: number, toX: number, y: number, width: number): ViewStyle => {
    const atLeft = fromX === 0;
    if (toX - fromX >= ANGLE_ROOM) return { top: y - 21, ...(atLeft ? styles.atLeft : styles.atRight) };
    return { top: y + 1, ...(atLeft ? { left: toX + 8 } : { right: width - fromX + 8 }) };
};

interface SunSceneProps {
    clock: SunClock;
    day: SunDay;
    scene: Scene;
    method: PrayerMethodId;
    readout: ReadoutShape;
    /** 0-1: a veil for the theme that is pure black, where a noon sky would dazzle */
    veil: number;
    onDrag: () => void;
    onRelease: () => void;
    onSeek: (minute: number) => void;
    onStep: (step: 1 | -1) => void;
    onNudge: (minutes: number) => void;
}

/** The sky, the ground and the sun between them; sideways drags move the sun and with it the time */
export const SunScene: React.FC<SunSceneProps> = ({ clock, day, scene, method, readout, veil, onDrag, onRelease, onSeek, onStep, onNudge }) => {
    const { t } = useTranslation();
    const { size: { width, height }, horizonY, groundHeight, tracks, focus } = scene;
    const [held, setHeld] = useState(false);

    // The pan responder is created once, so it reads the latest props through this ref
    const live = useRef({ clock, day, scene, onDrag, onRelease });
    live.current = { clock, day, scene, onDrag, onRelease };
    const grabbed = useRef({ minute: 0, dx: 0 });
    const pan = useRef(PanResponder.create((() => {
        const claims = (_: GestureResponderEvent, { dx, dy, x0, numberActiveTouches }: PanResponderGestureState) => {
            if (numberActiveTouches > 1) return false;
            const edge = Dimensions.get('window').width - EDGE_GUARD;
            if (!isWeb && (x0 < EDGE_GUARD || x0 > edge)) return false;
            return Math.abs(dx) > CLAIM_DISTANCE && Math.abs(dx) > Math.abs(dy) * 1.1;
        };
        const release = () => {
            setHeld(false);
            live.current.onRelease();
        };
        return {
            onMoveShouldSetPanResponder: claims,
            // The page scrolls, and a phone's ScrollView would take the touch before a child is asked
            onMoveShouldSetPanResponderCapture: claims,
            onPanResponderGrant: (_: GestureResponderEvent, { dx }: PanResponderGestureState) => {
                live.current.clock.stop();
                grabbed.current = { minute: live.current.clock.get().minute, dx };
                setHeld(true);
                live.current.onDrag();
            },
            onPanResponderMove: (_: GestureResponderEvent, { dx }: PanResponderGestureState) => {
                const { clock: sun, day: today, scene: shown } = live.current;
                const { zoom } = sun.get();
                sun.set(draggedMinute(today, shown, zoom, grabbed.current.minute, dx - grabbed.current.dx), zoom > 0.5 ? 1 : 0);
            },
            onPanResponderTerminationRequest: () => false,
            onPanResponderRelease: release,
            onPanResponderTerminate: release,
        };
    })())).current;

    const { scale: mosqueScale, x: mosqueX } = scene.mosque;
    const mosquePlace = [styles.mosque, { left: (-MOSQUE.width * mosqueScale) / 2 }];
    const inSky = { width, height: horizonY };
    const inGround = { width, height: groundHeight };
    const east = <Text style={styles.compass} maxFontSizeMultiplier={1.3}>{t('sun.east')}</Text>;
    const west = <Text style={styles.compass} maxFontSizeMultiplier={1.3}>{t('sun.west')}</Text>;

    return (
        <View {...pan.panHandlers} style={isWeb && (held ? webStyles.held : webStyles.free)}>
            <View style={{ width, height }}>
                <View style={[styles.clipped, inSky]} aria-hidden>
                    {tracks.sky.map((track, i) => (
                        <Driven key={i} clock={clock} opacity={track} style={StyleSheet.absoluteFill}>
                            <SkyLayer index={i} width={width} height={horizonY} />
                        </Driven>
                    ))}
                    <Driven clock={clock} opacity={tracks.stars} style={StyleSheet.absoluteFill}><Stars width={width} height={horizonY} /></Driven>
                    <Driven clock={clock} x={tracks.x} y={tracks.glowY} opacity={tracks.glow} style={styles.centre}>
                        <View style={[styles.glow, { transform: [{ scale: Math.min(2, Math.max(1, width / 520)) }] }]}>
                            <Svg width={2 * GLOW} height={2 * GLOW}>
                                <Defs>
                                    <RadialGradient id="sun-glow" cx="0.5" cy="0.5" r="0.5">
                                        <Stop offset="0" stopColor="#FFF0C0" stopOpacity={0.85} />
                                        <Stop offset="0.35" stopColor="#FFCF86" stopOpacity={0.38} />
                                        <Stop offset="1" stopColor="#FFB45E" stopOpacity={0} />
                                    </RadialGradient>
                                </Defs>
                                <Circle cx={GLOW} cy={GLOW} r={GLOW} fill="url(#sun-glow)" />
                            </Svg>
                        </View>
                    </Driven>
                    <Driven clock={clock} opacity={tracks.lightPath} only="day" style={StyleSheet.absoluteFill}><DayPath scene={scene} top={0} height={horizonY} color={PAPER} mark={GILDING} /></Driven>
                    <Driven clock={clock} opacity={tracks.inkPath} only="day" style={StyleSheet.absoluteFill}><DayPath scene={scene} top={0} height={horizonY} color={INK} mark={DARK_GILDING} /></Driven>
                    {focus && (
                        <>
                            <Driven clock={clock} opacity={tracks.lightPath} only="focus" style={StyleSheet.absoluteFill}><FocusPath scene={scene} top={0} height={horizonY} color={PAPER} mark={GILDING} /></Driven>
                            <Driven clock={clock} opacity={tracks.inkPath} only="focus" style={StyleSheet.absoluteFill}><FocusPath scene={scene} top={0} height={horizonY} color={INK} mark={DARK_GILDING} /></Driven>
                        </>
                    )}
                    <Driven clock={clock} x={tracks.x} y={tracks.y} scale={tracks.scale} style={styles.centre}>
                        <View style={[styles.disc, styles.high]} />
                        <Driven clock={clock} opacity={tracks.low} style={[styles.disc, styles.low]} />
                        <Driven clock={clock} only="focus" style={styles.disc}><Driven clock={clock} opacity={tracks.low}><Shade /></Driven></Driven>
                    </Driven>
                    {tracks.silhouette.map((track, i) => (
                        <Driven key={i} clock={clock} opacity={track} style={StyleSheet.absoluteFill}>
                            <Driven clock={clock} x={mosqueX} style={mosquePlace}><Mosque scale={mosqueScale} color={SILHOUETTE[i][1]} /></Driven>
                        </Driven>
                    ))}
                    <Driven clock={clock} opacity={tracks.lamps} style={StyleSheet.absoluteFill}>
                        <Driven clock={clock} x={mosqueX} style={mosquePlace}><Lamps scale={mosqueScale} /></Driven>
                    </Driven>
                </View>

                <View style={[styles.clipped, inGround]} aria-hidden>
                    {tracks.ground.map((track, i) => (
                        <Driven key={i} clock={clock} opacity={track} style={[StyleSheet.absoluteFill, { backgroundColor: GROUND[i][1] }]} />
                    ))}
                    <View style={[styles.depths, { transform: [{ translateX: (width - STRIP) / 2 }, { scaleX: (width + 2) / STRIP }] }]}><Depths height={groundHeight} /></View>
                    <Driven clock={clock} opacity={tracks.under} only="day" style={StyleSheet.absoluteFill}>
                        <DayPath scene={scene} top={horizonY} height={groundHeight} color={PAPER} mark={GILDING} />
                    </Driven>
                    <Driven clock={clock} opacity={tracks.night} only="day" style={StyleSheet.absoluteFill}>
                        {scene.angles.map(({ name, angle, y, fromX, toX }) => (
                            <React.Fragment key={name}>
                                <View style={[styles.level, { left: fromX, width: toX - fromX, top: y - horizonY }]} />
                                <Text style={[styles.angle, anglePlace(fromX, toX, y - horizonY, width)]} maxFontSizeMultiplier={1.3}>{angle}°</Text>
                            </React.Fragment>
                        ))}
                    </Driven>
                    {focus && (
                        <Driven clock={clock} only="focus" style={StyleSheet.absoluteFill}>
                            <FocusPath scene={scene} top={horizonY} height={groundHeight} color={PAPER} mark={GILDING} />
                            {focus.level && <Text style={[styles.angle, styles.atLeft, { top: focus.level.y - horizonY - 21 }]} maxFontSizeMultiplier={1.3}>{focus.level.angle}°</Text>}
                        </Driven>
                    )}
                    <View style={[StyleSheet.absoluteFill, { top: -horizonY }]}>
                        <Driven clock={clock} x={tracks.x} y={tracks.y} scale={tracks.scale} style={styles.centre}>
                            <View style={[styles.disc, styles.sunk]} />
                        </Driven>
                    </View>
                    <View style={styles.compassRow}>{day.facesSouth ? <>{east}{west}</> : <>{west}{east}</>}</View>
                </View>

                <View style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden><Sundial clock={clock} scene={scene} /></View>
                <Degrees clock={clock} day={day} scene={scene} />
                {veil > 0 && <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000000', opacity: veil }]} pointerEvents="none" />}
                <Readout clock={clock} day={day} method={method} shape={readout} />
                <SunHandle clock={clock} day={day} scene={scene} method={method} onStep={onStep} onNudge={onNudge} />
            </View>
            <DayBand clock={clock} day={day} scene={scene} onSeek={onSeek} />
        </View>
    );
};

/** The ground darkens downwards */
const Depths: React.FC<{ height: number }> = React.memo(({ height }) => (
    <Svg width={STRIP} height={height}>
        <Defs>
            <LinearGradient id="sun-depths" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#04100B" stopOpacity={0} />
                <Stop offset="1" stopColor="#04100B" stopOpacity={0.42} />
            </LinearGradient>
        </Defs>
        <Rect width={STRIP} height={height} fill="url(#sun-depths)" />
    </Svg>
));
Depths.displayName = 'Depths';

/** The low sun close up: pale above, glowing below */
const Shade: React.FC = React.memo(() => (
    <Svg width={2 * SUN_RADIUS} height={2 * SUN_RADIUS}>
        <Defs>
            <LinearGradient id="sun-shade" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#FFF0B8" />
                <Stop offset="1" stopColor="#FF9D4A" />
            </LinearGradient>
        </Defs>
        <Circle cx={SUN_RADIUS} cy={SUN_RADIUS} r={SUN_RADIUS} fill="url(#sun-shade)" />
    </Svg>
));
Shade.displayName = 'Shade';

/** How far under the horizon the sun is, beside it */
const Degrees: React.FC<{ clock: SunClock; day: SunDay; scene: Scene }> = ({ clock, day, scene }) => {
    const [{ depth, atLeft }, setShown] = useState({ depth: 0, atLeft: true });
    useEffect(() => {
        const follow = () => {
            const { minute } = clock.get();
            const now = { depth: Math.round(-sunAltitude(day.lat, day.lng, toInstant(day, minute))), atLeft: (minute < scene.span / 2) === day.facesSouth };
            setShown(last => (last.depth === now.depth && last.atLeft === now.atLeft ? last : now));
        };
        follow();
        return clock.subscribe(follow);
    }, [clock, day, scene.span]);
    return (
        <Driven clock={clock} x={scene.tracks.x} y={scene.tracks.y} opacity={scene.tracks.night} style={styles.centre}>
            <Driven clock={clock} only="day" style={[styles.depthPlace, atLeft ? styles.depthRight : styles.depthLeft]}>
                <Text style={styles.depth} maxFontSizeMultiplier={1.3} aria-hidden>{depth}°</Text>
            </Driven>
        </Driven>
    );
};

const webStyles = {
    free: { touchAction: 'pan-y', userSelect: 'none', cursor: 'grab' } as unknown as ViewStyle,
    held: { touchAction: 'pan-y', userSelect: 'none', cursor: 'grabbing' } as unknown as ViewStyle,
};

const styles = StyleSheet.create({
    clipped: {
        overflow: 'hidden',
    },
    // A point that the sun's place is given to; what is in it lies around it
    centre: {
        position: 'absolute',
        left: 0,
        top: 0,
        width: 0,
        height: 0,
    },
    glow: {
        position: 'absolute',
        left: -GLOW,
        top: -GLOW,
        width: 2 * GLOW,
        height: 2 * GLOW,
    },
    disc: {
        position: 'absolute',
        left: -SUN_RADIUS,
        top: -SUN_RADIUS,
        width: 2 * SUN_RADIUS,
        height: 2 * SUN_RADIUS,
        borderRadius: SUN_RADIUS,
    },
    high: {
        backgroundColor: '#FFF3C4',
    },
    low: {
        backgroundColor: '#FFA552',
    },
    sunk: {
        backgroundColor: '#F0B76630',
        borderWidth: 5,
        borderStyle: 'dashed',
        borderColor: GILDING,
    },
    depths: {
        position: 'absolute',
        left: 0,
        width: STRIP,
    },
    mosque: {
        position: 'absolute',
        left: 0,
        bottom: -1,
    },
    level: {
        position: 'absolute',
        height: 1.2,
        backgroundColor: GILDING,
    },
    angle: {
        position: 'absolute',
        fontSize: 14,
        lineHeight: 20,
        fontWeight: '600',
        color: GILDING,
        fontVariant: ['tabular-nums'],
    },
    atLeft: {
        left: SPACING.sm,
    },
    atRight: {
        right: SPACING.sm,
    },
    compassRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingHorizontal: SPACING.sm,
        paddingTop: 3,
    },
    compass: {
        fontSize: 13,
        lineHeight: 18,
        color: PAPER,
        opacity: 0.75,
    },
    depthPlace: {
        position: 'absolute',
        top: -10,
        width: 48,
    },
    // On the side that has room: the sun is at the scene's edges around midnight
    depthRight: {
        left: DAY_RADIUS + 6,
    },
    depthLeft: {
        right: DAY_RADIUS + 6,
        alignItems: 'flex-end',
    },
    depth: {
        fontSize: 14,
        lineHeight: 20,
        fontWeight: '700',
        color: PAPER,
        fontVariant: ['tabular-nums'],
    },
});
