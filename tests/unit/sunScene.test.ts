import { PRAYER_METHODS, PrayerMethodId, PrayerName } from '@/data/prayerMethods';
import { prayerRule } from '@/utils/methodComparison';
import { AsrFactor, PrayerPlace, calcPrayerTimes, shiftDay } from '@/utils/prayerCalc';
import { sunAltitude, sunPosition } from '@/utils/sky';
import { CalendarDay, RAD } from '@/utils/solar';
import { makeSunDay, marginAt, runningAt, sunDate } from '@/utils/sunDay';
import { SunScene, draggedMinute, makeScene, nextMoment, toInstant, toMinute, trackAt } from '@/utils/sunScene';
import { zoneClock } from '@/utils/timeZones';

const ISTANBUL: PrayerPlace = { lat: 41.0082, lng: 28.9784, country: 'TR', zone: 'Europe/Istanbul', height: 40 };
const MAKKAH: PrayerPlace = { lat: 21.4225, lng: 39.8262, country: 'SA', zone: 'Asia/Riyadh', height: 277 };
const SYDNEY: PrayerPlace = { lat: -33.8688, lng: 151.2093, country: 'AU', zone: 'Australia/Sydney', height: 20 };
const BERLIN: PrayerPlace = { lat: 52.52, lng: 13.405, country: 'DE', zone: 'Europe/Berlin', height: 34 };
const PARIS: PrayerPlace = { lat: 48.8566, lng: 2.3522, country: 'FR', zone: 'Europe/Paris', height: 35 };
const TROMSO: PrayerPlace = { lat: 69.6492, lng: 18.9553, country: 'NO', zone: 'Europe/Oslo', height: 10 };
const QUITO: PrayerPlace = { lat: -0.1807, lng: -78.4678, country: 'EC', zone: 'America/Guayaquil', height: 2850 };
const PLACES = { ISTANBUL, MAKKAH, SYDNEY, BERLIN, PARIS, TROMSO, QUITO };
const NAMES: PrayerName[] = ['imsak', 'gunes', 'ogle', 'ikindi', 'aksam', 'yatsi'];
const DATES: CalendarDay[] = [[1, 2], [3, 20], [3, 28], [6, 21], [9, 23], [10, 25], [12, 21]].map(([month, day]) => ({ year: 2027, month, day }));
const SIZE = { width: 390, height: 480, top: 120 };
const MINUTE = 60000;
const date = (month: number, day: number): CalendarDay => ({ year: 2027, month, day });
const momentOf = (day: ReturnType<typeof makeSunDay>, name: PrayerName) => day.moments.find(moment => moment.name === name)!;
const everyMinute = (scene: SunScene) => Array.from({ length: Math.floor(scene.span / 7) }, (_, i) => i * 7);

describe('the day of the sun', () => {
    it.each(Object.entries(PLACES))('has exactly the times of the prayer times screen: %s', (_, place) => {
        for (const method of Object.keys(PRAYER_METHODS) as PrayerMethodId[]) {
            for (const asr of [null, 1, 2] as (AsrFactor | null)[]) {
                for (const on of DATES) {
                    const times = calcPrayerTimes(place, on, method, asr ?? undefined);
                    const day = makeSunDay(place, method, asr, on);
                    for (const name of NAMES) {
                        expect([method, on, name, momentOf(day, name)?.at ?? null]).toEqual([method, on, name, times[name]]);
                    }
                    expect([...day.moments, ...day.absent]).toHaveLength(6);
                    for (const { name, at, rule, margin, sunAt } of day.moments) {
                        expect(rule).toEqual(prayerRule(place, { id: method, times }, name, asr));
                        expect(at).toBeGreaterThan(day.start);
                        expect(at).toBeLessThan(day.end);
                        // Diyanet takes one declination for the whole day; near the pole that shows by evening
                        expect(Math.abs(at - sunAt - margin * MINUTE)).toBeLessThan((place.lat > 60 ? 3 : 2) * MINUTE);
                    }
                }
            }
        }
    });

    it('shows the margins of Diyanet, and none where a method has none', () => {
        const diyanet = makeSunDay(ISTANBUL, 'diyanet', null, date(1, 2));
        expect(diyanet.moments.map(({ margin }) => margin)).toEqual([0, -7, 5, 4, 7, 0]);
        expect(makeSunDay(ISTANBUL, 'mwl', null, date(1, 2)).moments.every(({ margin, at, sunAt }) => margin === 0 && at === sunAt)).toBe(true);
    });

    it('puts the sun where the rule wants it', () => {
        for (const place of [ISTANBUL, SYDNEY, MAKKAH]) {
            for (const on of DATES) {
                const day = makeSunDay(place, 'diyanet', null, on);
                const altitude = (name: PrayerName) => sunAltitude(day.lat, day.lng, momentOf(day, name).sunAt);
                expect(altitude('gunes')).toBeCloseTo(day.horizon, 1);
                expect(altitude('aksam')).toBeCloseTo(day.horizon, 1);
                const length = 1 / Math.tan(altitude('ikindi') * RAD);
                expect(length).toBeCloseTo(day.shadow!.noon + 1, 1);
                expect(Math.abs(momentOf(day, 'ogle').sunAt - day.noon)).toBe(0);
            }
        }
    });

    it('names the prayer time that is running, over midnight too', () => {
        const winter = makeSunDay(ISTANBUL, 'diyanet', null, date(1, 2));
        expect(runningAt(winter, winter.start)).toBe('yatsi');
        for (const { name, at } of winter.moments) {
            expect(runningAt(winter, at)).toBe(name);
            expect(runningAt(winter, at - 1)).not.toBe(name);
        }
        // Yatsı comes after midnight in a June in Paris and is still the last one of its day
        const summer = makeSunDay(PARIS, 'mwl', null, date(6, 21));
        const yatsi = momentOf(summer, 'yatsi').at;
        expect(zoneClock('Europe/Paris', yatsi) < '12:00').toBe(true);
        expect(summer.moments[5].name).toBe('yatsi');
        expect(runningAt(summer, yatsi - MINUTE)).toBe('aksam');
        expect(sunDate(PARIS, 'mwl', yatsi)).toEqual(date(6, 21));
    });

    it('counts the minutes of a margin down', () => {
        const day = makeSunDay(ISTANBUL, 'diyanet', null, date(1, 2));
        const aksam = momentOf(day, 'aksam');
        expect(marginAt(day, aksam.at - 4 * MINUTE)).toMatchObject({ side: 'after', minutes: 4, moment: { name: 'aksam' } });
        expect(marginAt(day, aksam.at)).toBeNull();
        const gunes = momentOf(day, 'gunes');
        expect(marginAt(day, gunes.at)).toMatchObject({ side: 'before', moment: { name: 'gunes' } });
    });

    it('belongs to the day whose noon is nearest', () => {
        for (const on of DATES) {
            const day = makeSunDay(SYDNEY, 'mwl', null, on);
            expect(sunDate(SYDNEY, 'mwl', day.noon)).toEqual(on);
            expect(sunDate(SYDNEY, 'mwl', day.noon - 719 * MINUTE)).toEqual(on);
            expect(sunDate(SYDNEY, 'mwl', day.noon + 722 * MINUTE)).toEqual(shiftDay(on, 1));
        }
    });
});

describe('the scene', () => {
    it('has the sun over the horizon exactly while it is up', () => {
        for (const place of Object.values(PLACES)) {
            for (const on of DATES) {
                const day = makeSunDay(place, 'mwl', null, on);
                const scene = makeScene(day, SIZE, null);
                for (const minute of everyMinute(scene)) {
                    const altitude = sunAltitude(day.lat, day.lng, toInstant(day, minute));
                    const top = trackAt(scene.tracks.y, minute, 0) - 13;
                    if (altitude > day.horizon + 0.3) expect(top).toBeLessThan(scene.horizonY);
                    if (altitude < day.horizon - 0.3) expect(top).toBeGreaterThan(scene.horizonY);
                    expect(top).toBeGreaterThanOrEqual(SIZE.top - 1);
                    expect(top + 26).toBeLessThanOrEqual(SIZE.height);
                }
            }
        }
    });

    it('runs to the right facing south and to the left facing north', () => {
        for (const [place, later] of [[ISTANBUL, 1], [SYDNEY, -1]] as const) {
            const day = makeSunDay(place, 'diyanet', null, date(1, 2));
            const scene = makeScene(day, SIZE, null);
            const x = (name: PrayerName) => trackAt(scene.tracks.x, toMinute(day, momentOf(day, name).at), 0);
            expect(Math.sign(x('aksam') - x('gunes'))).toBe(later);
            // Sunrise is on the side the compass has it: east is left of south and right of north
            const { azimuth } = sunPosition(place.lat, place.lng, momentOf(day, 'gunes').at);
            expect(azimuth).toBeLessThan(180);
            expect(draggedMinute(day, scene, 0, 600, 10)).toBeCloseTo(600 + later * 10 * scene.span / SIZE.width, 5);
        }
    });

    it('throws the shadow away from the sun, as long as the ring at ikindi', () => {
        for (const place of [ISTANBUL, SYDNEY, MAKKAH, BERLIN]) {
            for (const factor of [1, 2] as const) {
                const day = makeSunDay(place, 'mwl', factor, date(3, 20));
                const scene = makeScene(day, SIZE, null);
                const at = (name: PrayerName) => toMinute(day, momentOf(day, name).sunAt);
                expect(trackAt(scene.tracks.shadowLength, at('ikindi'), 0) * 100 / scene.dial!.ikindi).toBeCloseTo(1, 1);
                expect(scene.dial!.steps).toHaveLength(factor);
                expect(scene.dial!.steps[factor - 1]).toBeCloseTo(scene.dial!.ikindi, 5);
                const reach = (name: PrayerName) => Math.cos(trackAt(scene.tracks.shadowAngle, at(name), 0) * RAD);
                const sun = (name: PrayerName) => trackAt(scene.tracks.x, at(name), 0) - SIZE.width / 2;
                expect(Math.sign(reach('ikindi'))).toBe(-Math.sign(sun('ikindi')));
                // At noon it points towards who looks, away from the sun in front
                if (Math.abs(place.lat) > 24) expect(Math.sin(trackAt(scene.tracks.shadowAngle, toMinute(day, day.noon), 0) * RAD)).toBeCloseTo(1, 2);
            }
        }
    });

    it('goes close to every prayer time and keeps the sun in view there', () => {
        for (const place of Object.values(PLACES)) {
            for (const on of DATES) {
                const day = makeSunDay(place, 'diyanet', null, on);
                for (const { name, at, sunAt } of day.moments) {
                    const scene = makeScene(day, SIZE, name);
                    const { from, to } = scene.focus!;
                    for (const ms of [at, sunAt]) {
                        const minute = toMinute(day, ms);
                        expect(minute).toBeGreaterThan(from);
                        expect(minute).toBeLessThan(to);
                        const [x, y] = [trackAt(scene.tracks.x, minute, 1), trackAt(scene.tracks.y, minute, 1)];
                        expect(x).toBeGreaterThan(0);
                        expect(x).toBeLessThan(SIZE.width);
                        expect(y).toBeGreaterThan(SIZE.top);
                        expect(y).toBeLessThan(SIZE.height);
                    }
                }
            }
        }
    });

    it('gives the native side tables it accepts', () => {
        for (const place of Object.values(PLACES)) {
            for (const on of DATES) {
                const day = makeSunDay(place, 'diyanet', null, on);
                const { tracks } = makeScene(day, SIZE, day.moments[0]?.name ?? null);
                for (const track of Object.values(tracks).flat()) {
                    for (const [at, to] of [[track.at, track.day], ...(track.focus ? [[track.focus.at, track.focus.to]] : [])]) {
                        expect(at).toHaveLength(to.length);
                        expect(at.length).toBeGreaterThan(1);
                        expect(at.every((minute, i) => i === 0 || minute >= at[i - 1])).toBe(true);
                        expect([...at, ...to].every(Number.isFinite)).toBe(true);
                    }
                }
            }
        }
    });

    it('has no sundial in the polar night and no crossing at the pole’s summer', () => {
        const night = makeSunDay(TROMSO, 'mwl', null, date(12, 21));
        expect(night.shadow).toBeNull();
        expect(makeScene(night, SIZE, null).dial).toBeNull();
        const light = makeScene(makeSunDay(TROMSO, 'mwl', null, date(6, 21)), SIZE, null);
        expect(everyMinute(light).every(minute => trackAt(light.tracks.y, minute, 0) < light.horizonY)).toBe(true);
    });

    it('steps from one prayer time to the next', () => {
        const day = makeSunDay(ISTANBUL, 'diyanet', null, date(1, 2));
        const names: PrayerName[] = [];
        for (let moment = nextMoment(day, 0, 1); moment; moment = nextMoment(day, toMinute(day, moment.at), 1)) names.push(moment.name);
        expect(names).toEqual(NAMES);
        expect(nextMoment(day, toMinute(day, momentOf(day, 'ikindi').at), -1)?.name).toBe('ogle');
        expect(nextMoment(day, 0, -1)).toBeNull();
    });
});
