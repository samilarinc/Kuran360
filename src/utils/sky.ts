import { RAD, sunAt } from '@/utils/solar';

/** The sky's colour just above the horizon by the sun's altitude in degrees: night over the binding's green, dusk, day */
const SKY: [altitude: number, color: string][] = [
    [-20, '#0B1A15'], [-17, '#14322B'], [-12, '#31504C'], [-6, '#B3735B'], [-1, '#EEA55F'], [3, '#F4D193'], [12, '#D8E8D4'], [60, '#C2E2DD'],
];

/** Degrees of the sun's centre above the horizon, without refraction, at an instant (epoch milliseconds) */
export const sunAltitude = (lat: number, lng: number, ms: number) => {
    const { declination, equationOfTime } = sunAt(ms);
    const hourAngle = ((((ms / 60000) % 1440) + 4 * lng + equationOfTime - 720) / 4) * RAD;
    const latitude = lat * RAD;
    return Math.asin(Math.sin(latitude) * Math.sin(declination) + Math.cos(latitude) * Math.cos(declination) * Math.cos(hourAngle)) / RAD;
};

const channels = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

export const skyColor = (altitude: number) => {
    const above = SKY.findIndex(([at]) => at >= altitude);
    if (above === 0) return SKY[0][1];
    if (above < 0) return SKY[SKY.length - 1][1];
    const [[low, from], [high, to]] = [SKY[above - 1], SKY[above]];
    const share = (altitude - low) / (high - low);
    const end = channels(to);
    return `#${channels(from).map((value, i) => Math.round(value + (end[i] - value) * share).toString(16).padStart(2, '0')).join('')}`;
};
