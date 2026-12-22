import { getQiblaBearing, getKaabaDistanceKm, getQiblaPath, normalizeDegrees, shortestAngleDelta } from '@/utils/qibla';

describe('qibla', () => {
    it('points to the published qibla angles of Turkish cities', () => {
        expect(getQiblaBearing(41.0082, 28.9784)).toBeCloseTo(151.6, 0); // İstanbul
        expect(getQiblaBearing(39.9334, 32.8597)).toBeCloseTo(160.2, 0); // Ankara
    });

    it('measures the distance to the Kaaba', () => {
        expect(getKaabaDistanceKm(41.0082, 28.9784)).toBeGreaterThan(2350);
        expect(getKaabaDistanceKm(41.0082, 28.9784)).toBeLessThan(2450);
        expect(getKaabaDistanceKm(21.422487, 39.826206)).toBeCloseTo(0, 5);
    });

    it('turns the compass the short way round', () => {
        expect(normalizeDegrees(-30)).toBe(330);
        expect(shortestAngleDelta(350, 10)).toBe(20);
        expect(shortestAngleDelta(10, 350)).toBe(-20);
    });

    it('draws the line along the qibla, from the user to the Kaaba', () => {
        const path = getQiblaPath(41.0082, 28.9784);
        const [a, b] = path;
        const end = path[path.length - 1];
        expect(a.lat).toBeCloseTo(41.0082, 6);
        expect(end.lat).toBeCloseTo(21.422487, 4);
        expect(end.lng).toBeCloseTo(39.826206, 4);
        // The first stretch leaves in the qibla direction
        const drawn = (Math.atan2((b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180), b.lat - a.lat) * 180) / Math.PI;
        expect(drawn).toBeCloseTo(getQiblaBearing(41.0082, 28.9784), 0);
    });

    it('never jumps across the date line', () => {
        const path = getQiblaPath(-18, -179);
        path.slice(1).forEach((p, i) => expect(Math.abs(p.lng - path[i].lng)).toBeLessThan(30));
    });
});
