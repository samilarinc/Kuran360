import { RAD, sunAt } from '@/utils/solar';

/** The sky's colour just above the horizon and overhead by the sun's altitude in degrees: night over the binding's green, dusk, day */
export const SKY: [altitude: number, horizon: string, zenith: string][] = [
    [-20, '#0B1A15', '#06100D'], [-17, '#14322B', '#081713'], [-12, '#31504C', '#0C2326'], [-6, '#B3735B', '#1C3F49'],
    [-1, '#EEA55F', '#264E5C'], [3, '#F4D193', '#5D9CAF'], [12, '#D8E8D4', '#6FB2C1'], [60, '#C2E2DD', '#4B9DB5'],
];

/** Where the sun's centre is, in degrees: above the horizon, without refraction, and from north through east */
export const sunPosition = (lat: number, lng: number, ms: number) => {
    const { declination, equationOfTime } = sunAt(ms);
    const hourAngle = ((((ms / 60000) % 1440) + 4 * lng + equationOfTime - 720) / 4) * RAD;
    const latitude = lat * RAD;
    const altitude = Math.asin(Math.sin(latitude) * Math.sin(declination) + Math.cos(latitude) * Math.cos(declination) * Math.cos(hourAngle));
    const east = -Math.cos(declination) * Math.sin(hourAngle);
    const north = Math.sin(declination) * Math.cos(latitude) - Math.cos(declination) * Math.sin(latitude) * Math.cos(hourAngle);
    return { altitude: altitude / RAD, azimuth: (Math.atan2(east, north) / RAD + 360) % 360 };
};

/** Degrees of the sun's centre above the horizon, without refraction, at an instant (epoch milliseconds) */
export const sunAltitude = (lat: number, lng: number, ms: number) => sunPosition(lat, lng, ms).altitude;

const channels = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

/** The colour between the stops around an altitude */
export const colorAt = (stops: [altitude: number, color: string][], altitude: number) => {
    const above = stops.findIndex(([at]) => at >= altitude);
    if (above === 0) return stops[0][1];
    if (above < 0) return stops[stops.length - 1][1];
    const [[low, from], [high, to]] = [stops[above - 1], stops[above]];
    const share = (altitude - low) / (high - low);
    const end = channels(to);
    return `#${channels(from).map((value, i) => Math.round(value + (end[i] - value) * share).toString(16).padStart(2, '0')).join('')}`;
};

const HORIZON_SKY = SKY.map(([altitude, horizon]): [number, string] => [altitude, horizon]);
const ZENITH_SKY = SKY.map(([altitude, , zenith]): [number, string] => [altitude, zenith]);

export const skyColor = (altitude: number) => colorAt(HORIZON_SKY, altitude);
export const zenithColor = (altitude: number) => colorAt(ZENITH_SKY, altitude);
