import type { PrayerName } from '@/data/prayerMethods';
import { SKY, sunPosition } from '@/utils/sky';
import type { SunDay, SunMoment } from '@/utils/sunDay';

/**
 * The sun scene's geometry: where everything is at each minute of a day, worked out once per day and size. While the
 * sun is dragged only the minute changes, and the tables here turn it into positions and opacities.
 */

const MINUTE = 60000;

/** The sun as drawn; it is scaled down from here */
export const SUN_RADIUS = 44;
/** In the view of the whole day */
export const DAY_RADIUS = 13;
/** The sun's real radius, in degrees */
const DISC = 0.267;
/** Above the ground plane one looks down on it this flatly: a circle on it is an ellipse of this height */
export const FLATTENING = 0.34;
/** Under this the stick would be a dot, and its shadow a line across the whole scene */
const LEAST_STICK = 9;

/** The ground under the same altitudes: ink green by day, sinking into the binding's black */
export const GROUND: [altitude: number, color: string][] = [[-18, '#0B1A14'], [-6, '#13291F'], [0, '#1D4434'], [12, '#2F6B52']];
/** The mosque against that sky */
export const SILHOUETTE: [altitude: number, color: string][] = [[-14, '#050D0A'], [-2, '#1B3A30'], [14, '#4F8672']];

export interface SceneSize {
    width: number;
    height: number;
    /** The sun's arc stays under this */
    top: number;
    /** The arc takes the whole height whatever the date; else it grows and sinks with the year */
    fill?: boolean;
}

/**
 * A value over the day: `day[i]` at minute `at[i]`, straight lines between. `focus` is its own table for the close
 * view of one prayer time; the scene passes from one to the other as it zooms.
 */
export interface Track {
    at: number[];
    day: number[];
    focus?: { at: number[]; to: number[] };
}

export interface SceneMark { name: PrayerName; x: number; y: number }

export interface SceneFocus {
    moment: SunMoment;
    /** Minutes at the two ends of the view */
    from: number;
    to: number;
    path: string;
    /** Where the sun stands at the timetable's time */
    ring: { x: number; y: number; radius: number };
    /** Where the sun is at the rule's angle under the horizon */
    level: { y: number; angle: number } | null;
}

export interface Sundial {
    x: number;
    y: number;
    stick: number;
    /** Radii of the noon shadow and of the one at ikindi, before flattening */
    noon: number;
    ikindi: number;
    /** Each length of the stick between them */
    steps: number[];
}

export interface SunScene {
    size: SceneSize;
    /** Minutes of the day shown */
    span: number;
    horizonY: number;
    groundHeight: number;
    path: string;
    marks: SceneMark[];
    /** Where the night's two angles lie, for methods that have them */
    angles: { name: 'imsak' | 'yatsi'; angle: number; y: number; fromX: number; toX: number }[];
    dial: Sundial | null;
    mosque: { scale: number; x: Track };
    focus: SceneFocus | null;
    tracks: {
        x: Track; y: Track; scale: Track;
        /** One layer of sky per entry of SKY, of ground per entry of GROUND, of silhouette per entry of SILHOUETTE */
        sky: Track[]; ground: Track[]; silhouette: Track[];
        stars: Track; lamps: Track; lightPath: Track; inkPath: Track;
        glow: Track; glowY: Track; low: Track;
        /** What belongs to the night under the horizon, and to the day on the ground */
        night: Track; under: Track; dialShown: Track;
        shadowAngle: Track; shadowLength: Track; shadowHalf: Track; shadow: Track;
    };
}

/** The mosque is drawn in a box of this size */
export const MOSQUE = { width: 240, height: 150 };

/** Length of the bar the shadow is stretched from */
export const SHADOW_BAR = 100;

export const toMinute = (day: SunDay, ms: number) => (ms - day.start) / MINUTE;
export const toInstant = (day: SunDay, minute: number) => day.start + minute * MINUTE;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const ramp = (value: number, from: number, to: number) => clamp((value - from) / (to - from), 0, 1);

/** The value of a table at a minute */
export const valueAt = (at: number[], to: number[], minute: number) => {
    if (minute <= at[0]) return to[0];
    let low = 0;
    let high = at.length - 1;
    if (minute >= at[high]) return to[high];
    while (high - low > 1) {
        const middle = (low + high) >> 1;
        if (at[middle] <= minute) low = middle;
        else high = middle;
    }
    return to[low] + ((to[high] - to[low]) * (minute - at[low])) / (at[high] - at[low]);
};

export const trackAt = ({ at, day, focus }: Track, minute: number, zoom: number) => {
    const whole = zoom < 1 || !focus ? valueAt(at, day, minute) : 0;
    return !focus || zoom === 0 ? whole : whole * (1 - zoom) + valueAt(focus.at, focus.to, minute) * zoom;
};

/**
 * Opacity of a stack of layers, each over the one before it, so that they blend like the colours they stand for. A
 * layer goes only when the second one above it is whole: nothing under the stack shines through on the way.
 */
const layer = (levels: number[], index: number) => (altitude: number) => {
    if (index > 0 && altitude <= levels[index - 1]) return 0;
    if (index + 2 < levels.length && altitude >= levels[index + 2]) return 0;
    return index === 0 ? 1 : ramp(altitude, levels[index - 1], levels[index]);
};

/** Refraction lifts the sun at the horizon by about its own size, and hardly at all higher up */
const lifted = (altitude: number) => altitude + 0.566 * Math.exp(-Math.max(altitude, -1) / 6);

const line = (points: [number, number][]) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');

export const makeScene = (day: SunDay, size: SceneSize, focused: PrayerName | null): SunScene => {
    const { width, height, top, fill } = size;
    const span = (day.end - day.start) / MINUTE;
    const horizonY = Math.round(height * 0.68);
    const groundHeight = height - horizonY;
    const noonMinute = toMinute(day, day.noon);
    const moments = day.moments.map(moment => ({ ...moment, minute: toMinute(day, moment.at), sunMinute: toMinute(day, moment.sunAt) }));
    const ikindi = moments.find(({ name }) => name === 'ikindi');

    const position = (minute: number) => sunPosition(day.lat, day.lng, toInstant(day, minute));
    // The arc's height keeps its scale all year: it grows and sinks with the date
    const ofYear = 90 - Math.max(0, Math.abs(day.lat) - 23.44);
    const highest = fill ? Math.max(ofYear * 0.25, position(noonMinute).altitude) : ofYear;
    const sunk = horizonY + DAY_RADIUS;
    const depths = groundHeight - 2 * DAY_RADIUS - 2;
    const dayY = (altitude: number) => {
        const above = altitude - day.horizon;
        return above >= 0
            ? sunk - (above / (highest - day.horizon)) ** 0.8 * (sunk - top - DAY_RADIUS)
            : sunk + depths * (1 - Math.exp(above / 13));
    };
    const side = (share: number) => (day.facesSouth ? share : 1 - share) * width;
    const dayX = (minute: number) => side(minute / span);

    const minutes = new Set<number>([0, span]);
    for (let minute = 0; minute < span; minute += 5) minutes.add(minute);
    for (let minute = -30; minute <= 30; minute++) minutes.add(noonMinute + minute);
    for (const { minute, sunMinute } of moments) minutes.add(minute).add(sunMinute);
    const at = [...minutes].filter(minute => minute >= 0 && minute <= span).sort((a, b) => a - b);
    const sun = at.map(position);
    const byAltitude = (value: (altitude: number) => number): Track => ({ at, day: sun.map(({ altitude }) => value(altitude)) });

    const focus = makeFocus();
    const x: Track = { at, day: at.map(dayX), focus: focus && { at: focus.at, to: focus.at.map(focus.x) } };
    const y: Track = { at, day: sun.map(({ altitude }) => dayY(altitude)), focus: focus && { at: focus.at, to: focus.at.map(focus.y) } };

    function makeFocus() {
        const moment = moments.find(({ name }) => name === focused);
        if (!moment) return undefined;
        const half = width < 480 ? 20 : 25;
        const middle = (moment.minute + moment.sunMinute) / 2;
        const reach = Math.max(half, Math.abs(moment.minute - moment.sunMinute) * 1.5);
        const [from, to] = [Math.max(0, middle - reach), Math.min(span, middle + reach)];
        const window = Array.from({ length: 101 }, (_, i) => from + ((to - from) * i) / 100);
        const altitudes = window.map(minute => position(minute).altitude);
        const heights = new Map(window.map((minute, i) => [minute, altitudes[i]]));
        const altitudeAt = (minute: number) => heights.get(minute) ?? position(minute).altitude;
        const centre = position(moment.sunMinute).altitude;
        const spread = Math.max(...altitudes) - Math.min(...altitudes);
        const halfway = (Math.max(...altitudes) + Math.min(...altitudes)) / 2;

        let radius = 24;
        let focusY = (minute: number) => dayY(altitudeAt(minute));
        if (moment.rule.kind === 'sunrise' || moment.rule.kind === 'sunset') {
            radius = Math.min(SUN_RADIUS, width * 0.11, height * 0.1);
            const own = lifted(day.horizon);
            const room = groundHeight - 2 * radius;
            // To scale with the disc at the horizon, closer together away from it and never through the ground's edge
            focusY = minute => {
                const sinking = -Math.asinh((lifted(altitudeAt(minute)) - own) / DISC) * radius;
                return horizonY + radius + (sinking > 0 ? room * (1 - Math.exp(-sinking / room)) : sinking);
            };
        } else if (moment.name === 'ogle' && centre > 10) {
            const drop = Math.max(0.05, centre - Math.min(...altitudes));
            focusY = minute => top + radius + 14 + ((centre - altitudeAt(minute)) / drop) * Math.min(56, horizonY * 0.16);
        } else if (altitudes.every(altitude => altitude > day.horizon + 2) && spread > 0.5) {
            const middleY = (top + horizonY) / 2;
            focusY = minute => middleY - ((altitudeAt(minute) - halfway) / spread) * (horizonY - top) * 0.5;
        } else if (altitudes.every(altitude => altitude < day.horizon - 4) && spread > 0.5) {
            radius = 16;
            focusY = minute => horizonY + groundHeight / 2 - ((altitudeAt(minute) - halfway) / spread) * (groundHeight - 2 * radius - 8);
        }
        const focusX = (minute: number) => side((minute - from) / (to - from));
        return {
            moment, from, to, radius, at: window, x: focusX, y: focusY,
            // The dashed line ends where the words above begin
            path: line(window.map((minute): [number, number] => [focusX(minute), focusY(minute)]).filter(point => point[1] > top)),
            ring: { x: focusX(moment.minute), y: focusY(moment.minute), radius },
            level: moment.rule.kind === 'sunBelow' ? { y: focusY(moment.sunMinute), angle: moment.rule.angle } : null,
        };
    }

    const dial = makeDial();
    function makeDial(): Sundial | null {
        if (!day.shadow || !ikindi || ikindi.rule.kind === 'noShadow') return null;
        const { noon, growth } = day.shadow;
        const outer = Math.min(width * 0.3, 130, (groundHeight * 0.44) / FLATTENING);
        const stick = outer / (noon + growth);
        if (stick < LEAST_STICK) return null;
        return {
            x: width / 2, y: horizonY + groundHeight * 0.46, stick, noon: noon * stick, ikindi: outer,
            steps: Array.from({ length: Math.ceil(growth) }, (_, i) => (noon + Math.min(i + 1, growth)) * stick),
        };
    }

    const mosque = placeMosque();
    /**
     * Out of the way of the rising and the setting sun: in the middle under a high arc, else beside the evening's end.
     * Close up it steps aside, as the sun is in the middle then.
     */
    function placeMosque() {
        const full = Math.min(1.15, (horizonY * 0.44) / MOSQUE.height, (width * 0.36) / MOSQUE.width);
        const underArc = horizonY - dayY(position(noonMinute).altitude) - DAY_RADIUS > MOSQUE.height * full * 1.05;
        const sunset = moments.find(({ name }) => name === 'aksam');
        const room = sunset ? (1 - sunset.sunMinute / span) * width - DAY_RADIUS - 8 : width;
        const scale = underArc ? full : clamp(room / MOSQUE.width, full * 0.6, full);
        const half = (MOSQUE.width * scale) / 2 + 4;
        const aside = day.facesSouth ? width - half : half;
        const asideClose = focused === 'gunes' ? width - aside : aside;
        return {
            scale,
            x: { at: [0, span], day: underArc ? [width / 2, width / 2] : [aside, aside], focus: { at: [0, span], to: [asideClose, asideClose] } },
        };
    }

    // Where a shadow points on the ground as one sees it, clockwise from the right; kept from jumping by whole turns
    let turned = 0;
    const shadowAngles = sun.map(({ azimuth }, i) => {
        const towards = ((azimuth + 180) * Math.PI) / 180;
        const facing = day.facesSouth ? 1 : -1;
        const angle = (Math.atan2(facing * Math.cos(towards), -facing * Math.sin(towards)) * 180) / Math.PI;
        turned = i === 0 ? angle : angle + 360 * Math.round((turned - angle) / 360);
        return turned;
    });
    const longest = dial ? Math.max(width, dial.ikindi * 4) : 0;
    const lengths = sun.map(({ altitude }) => (dial && altitude > 0 ? Math.min(longest, dial.stick / Math.tan((altitude * Math.PI) / 180)) : longest));

    const levels = SKY.map(([altitude]) => altitude);
    const grounds = GROUND.map(([altitude]) => altitude);
    const silhouettes = SILHOUETTE.map(([altitude]) => altitude);
    const byDay = (altitude: number) => ramp(altitude, -1, 4);

    return {
        size, span, horizonY, groundHeight,
        path: line(at.map((minute, i): [number, number] => [x.day[i], y.day[i]])),
        marks: moments.map(({ name, sunMinute }) => ({ name, x: dayX(sunMinute), y: dayY(position(sunMinute).altitude) })),
        angles: moments.flatMap(({ name, rule, sunMinute }) => {
            if ((name !== 'imsak' && name !== 'yatsi') || rule.kind !== 'sunBelow') return [];
            const crossingX = dayX(sunMinute);
            const outward = (name === 'imsak') === day.facesSouth ? 0 : width;
            return [{ name, angle: rule.angle, y: dayY(-rule.angle), fromX: Math.min(crossingX, outward), toX: Math.max(crossingX, outward) }];
        }),
        dial, mosque,
        focus: focus ? { moment: focus.moment, from: focus.from, to: focus.to, path: focus.path, ring: focus.ring, level: focus.level } : null,
        tracks: {
            x, y,
            scale: { at: [0, span], day: [DAY_RADIUS / SUN_RADIUS, DAY_RADIUS / SUN_RADIUS], focus: focus && { at: [0, span], to: [focus.radius / SUN_RADIUS, focus.radius / SUN_RADIUS] } },
            sky: levels.map((_, i) => byAltitude(layer(levels, i))),
            ground: grounds.map((_, i) => byAltitude(layer(grounds, i))),
            silhouette: silhouettes.map((_, i) => byAltitude(layer(silhouettes, i))),
            stars: byAltitude(altitude => ramp(-altitude, 6, 15)),
            lamps: byAltitude(altitude => ramp(-altitude, 0.5, 5)),
            lightPath: byAltitude(altitude => 1 - byDay(altitude)),
            inkPath: byAltitude(byDay),
            glow: byAltitude(altitude => (altitude < 0 ? ramp(altitude, -15, -2) : 1 - 0.45 * ramp(altitude, 4, 25))),
            glowY: { at, day: y.day.map(value => Math.min(value, horizonY + DAY_RADIUS)), focus: focus && { at: focus.at, to: focus.at.map(minute => Math.min(focus.y(minute), horizonY + focus.radius)) } },
            low: byAltitude(altitude => 1 - ramp(altitude, 1, 12)),
            night: byAltitude(altitude => ramp(-altitude, 2, 8)),
            under: byAltitude(altitude => 0.35 + 0.65 * ramp(-altitude, 0, 6)),
            dialShown: byAltitude(altitude => ramp(altitude, 0, 4)),
            shadowAngle: { at, day: shadowAngles },
            shadowLength: { at, day: lengths.map(length => length / SHADOW_BAR) },
            shadowHalf: { at, day: lengths.map(length => length / 2) },
            shadow: byAltitude(altitude => ramp(altitude, 0.5, 5)),
        },
    };
};

/** The minute under a finger that moved the sun `dx` pixels sideways from minute `from` */
export const draggedMinute = (day: SunDay, { size, span, focus }: SunScene, zoom: number, from: number, dx: number) => {
    const perPixel = (zoom > 0.5 && focus ? focus.to - focus.from : span) / size.width;
    const [first, last] = zoom > 0.5 && focus ? [focus.from, focus.to] : [0, span];
    return clamp(from + (day.facesSouth ? dx : -dx) * perPixel, first, last - 0.01);
};

/** The prayer time next after or before a minute, or null at the day's end */
export const nextMoment = (day: SunDay, minute: number, step: 1 | -1): SunMoment | null => {
    const at = (moment: SunMoment) => toMinute(day, moment.at);
    return (step > 0 ? day.moments.find(moment => at(moment) > minute + 0.5) : [...day.moments].reverse().find(moment => at(moment) < minute - 0.5)) ?? null;
};
