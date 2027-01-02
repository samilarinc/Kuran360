import { Fix, followRoute, isBetterFix } from '@/utils/routeFollowing';
import { stepText } from '@/utils/routeText';
import type { Route, RouteStep } from '@/utils/routing';
import en from '@/locales/en.json';
import tr from '@/locales/tr.json';

const metres = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => Math.hypot(a.lat - b.lat, a.lng - b.lng) * 111_195;
/** North along the equator's meridian, 1000 m */
const route: Route = {
    mode: 'foot', metres: 1000, seconds: 750, climb: 0, descent: 0, startGap: 0, endGap: 0, from: { lat: 0, lng: 0 },
    points: [{ lat: 0, lng: 0 }, { lat: 1000 / 111_195, lng: 0 }],
    steps: [{ kind: 'start', metres: 1000, seconds: 750, at: 0, heading: 0 }, { kind: 'arrive', metres: 0, seconds: 0, at: 1 }],
};
const goal = route.points[1];
const fix = (north: number, east: number, time: number, accuracy = 10): Fix => ({ lat: north / 111_195, lng: east / 111_195, accuracy, time });
const follow = (at: Fix, before: ReturnType<typeof followRoute> | null = null, on = route) => followRoute(on, goal, at, before, metres);

describe('following a route', () => {
    it('asks for a new route only after a while beside the old one', () => {
        const on = follow(fix(300, 20, 0));
        expect(on).toMatchObject({ offSince: null, lost: false, arrived: false });
        const off = follow(fix(300, 60, 1000), on);
        expect(off).toMatchObject({ offSince: 1000, lost: false });
        expect(follow(fix(300, 70, 8000), off).lost).toBe(true);
        expect(follow(fix(300, 10, 8000), off)).toMatchObject({ offSince: null, lost: false });
    });

    it('believes a rough position less', () => {
        expect(follow(fix(300, 60, 0, 80)).offSince).toBeNull();
    });

    it('lets the user walk from the door to the first street', () => {
        const fromDoor = { ...route, startGap: 90 };
        expect(follow(fix(0, 90, 0), null, fromDoor).offSince).toBeNull();
        expect(follow(fix(300, 90, 0), null, fromDoor).offSince).toBe(0);
    });

    it('knows when it is over', () => {
        expect(follow(fix(985, 0, 0)).arrived).toBe(true);
        expect(follow(fix(900, 0, 0)).arrived).toBe(false);
    });

    it('has not arrived where the route merely is the nearest', () => {
        expect(follow(fix(1250, 0, 0)).arrived).toBe(false);
        expect(follow(fix(985, 0, 0, 80)).arrived).toBe(false);
        // Past the place, and for a while: a new route back is due
        expect(follow(fix(1250, 0, 8000), follow(fix(1250, 0, 0))).lost).toBe(true);
    });

    it('takes the guidance up again when the user walks on', () => {
        const there = follow(fix(990, 0, 0));
        expect(there.arrived).toBe(true);
        // In the lobby the position jumps about
        expect(follow(fix(900, 60, 3000, 90), there).arrived).toBe(true);
        expect(follow(fix(970, 20, 3000), there).arrived).toBe(true);
        expect(follow(fix(1080, 0, 3000), there).arrived).toBe(false);
    });

    it('ends at the last street when the door is a little way off it', () => {
        const toDoor = { ...route, endGap: 50 }, door = { lat: goal.lat, lng: 50 / 111_195 };
        const at = (east: number) => followRoute(toDoor, door, fix(1000, east, 0), null, metres);
        expect(at(0).arrived).toBe(true);
        expect(at(30)).toMatchObject({ offSince: null });
        const far = { ...route, endGap: 300 };
        expect(followRoute(far, { lat: goal.lat, lng: 300 / 111_195 }, fix(1000, 0, 0), null, metres).arrived).toBe(false);
    });

    it('drops a rough position right after a good one, but not for ever', () => {
        const good = fix(0, 0, 0, 12);
        expect(isBetterFix(null, fix(0, 0, 0, 200))).toBe(true);
        expect(isBetterFix(good, fix(0, 80, 2000, 90))).toBe(false);
        expect(isBetterFix(good, fix(0, 80, 20_000, 90))).toBe(true);
        expect(isBetterFix(good, fix(0, 5, 2000, 25))).toBe(true);
    });
});

describe('a route in words', () => {
    const texts = (locale: object) => ((key: string, values: Record<string, unknown> = {}) => {
        const text = key.split('.').reduce<any>((at, part) => at?.[part], locale);
        if (typeof text !== 'string') throw new Error(`No text for ${key}`);
        return text.replace(/\{\{(\w+)\}\}/g, (_, name) => String(values[name]));
    }) as any;
    const step = (more: Partial<RouteStep>): RouteStep => ({ kind: 'turn', metres: 1, seconds: 1, at: 0, ...more });
    const name = { ar: 'شارع أجياد', en: 'Ajyad Street', tr: 'Ecyad Caddesi' };
    const turkish = (more: Partial<RouteStep>, mode: 'foot' | 'car' = 'foot') => stepText(step(more), mode, texts(tr), 'tr');
    const english = (more: Partial<RouteStep>, mode: 'foot' | 'car' = 'foot') => stepText(step(more), mode, texts(en), 'en');

    it('reads well in both languages', () => {
        expect(turkish({ kind: 'start', heading: 44 })).toBe('Kuzeydoğuya doğru yürüyün');
        expect(turkish({ kind: 'start', heading: 350, name }, 'car')).toBe('Ecyad Caddesi üzerinde kuzeye doğru ilerleyin');
        expect(turkish({ direction: 'left', name })).toBe('Sola dönün ve Ecyad Caddesi üzerinden devam edin');
        expect(turkish({ kind: 'roundabout', exit: 2 })).toBe('Dönel kavşakta 2. çıkıştan çıkın');
        expect(turkish({ kind: 'steps', up: true })).toBe('Merdivenden çıkın');
        expect(turkish({ kind: 'steps' })).toBe('Merdiveni kullanın');
        expect(turkish({ kind: 'steps', up: false, direction: 'left' })).toBe('Sola dönün ve merdivenden inin');
        expect(turkish({ kind: 'square', direction: 'slight-right' })).toBe('Hafif sağa dönün ve meydandan geçin');
        expect(turkish({ kind: 'start', heading: 0, name, beside: true })).toBe('Kuzeye doğru yürüyün');
        expect(english({ kind: 'start', heading: 44 })).toBe('Walk northeast');
        expect(english({ kind: 'escalator', direction: 'straight' })).toBe('Take the escalator');
        expect(english({ kind: 'square', direction: 'left' })).toBe('Turn left and cross the square');
        expect(english({ direction: 'left', name })).toBe('Turn left onto Ajyad Street');
        expect(english({ kind: 'keep', direction: 'slight-right', tunnel: true })).toBe('Keep right and enter the tunnel');
    });

    it('keeps an Arabic name from turning the sentence round', () => {
        const arabic = { ar: 'شارع أجياد', en: '', tr: '' };
        expect(turkish({ direction: 'left', name: arabic })).toBe('Sola dönün ve \u2068شارع أجياد\u2069 üzerinden devam edin');
    });

    it('has a sentence for every instruction there can be', () => {
        const kinds: RouteStep['kind'][] = ['start', 'turn', 'keep', 'continue', 'roundabout', 'steps', 'escalator', 'square', 'arrive'];
        const directions = ['straight', 'slight-left', 'left', 'sharp-left', 'slight-right', 'right', 'sharp-right', 'uturn', undefined] as const;
        for (const say of [turkish, english]) for (const kind of kinds) for (const direction of directions) for (const tunnel of [false, true]) for (const named of [name, undefined]) for (const up of [true, false, undefined]) {
            for (const mode of ['foot', 'car'] as const) expect(say({ kind, direction, tunnel, name: named, up, heading: 180, exit: 1 }, mode)).not.toMatch(/undefined|\{\{/);
        }
    });
});
