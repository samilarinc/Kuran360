import { Fix, isBetterFix } from '@/utils/routeFollowing';

/**
 * Listening for the phone's position, apart from React and from the location module. Silence is no answer: a phone lying
 * still reports nothing new either, so after a while without news the position is asked for outright.
 */

/**
 * off: not asked for yet; blocked: refused for good, only the system's settings can change it;
 * missing: allowed, but no position came so far (indoors, or location is switched off); lost: there was one, and no more
 */
export type PositionState = 'off' | 'searching' | 'found' | 'refused' | 'blocked' | 'missing' | 'lost';

export interface PositionSource {
    /** `ask`: the system may offer to switch location on */
    watch: (onFix: (fix: Fix) => void, ask: boolean) => Promise<{ remove: () => void }>;
    /** One fresh position */
    once: () => Promise<Fix>;
}

const QUIET_MS = 20_000;
const ONCE_MS = 10_000;
/** A position this old still tells where the user stands */
const FRESH_MS = 30_000;

export const createPositionWatch = (source: PositionSource, onChange: (fix: Fix | null, state: PositionState) => void) => {
    let last: Fix | null = null, heardAt = 0, state: PositionState = 'off';
    let subscription: { remove: () => void } | null = null;
    let opening = false, asking = false, stopped = false;
    let quiet: ReturnType<typeof setTimeout> | undefined;
    const waiting = new Set<{ good: (fix: Fix) => boolean; done: (fix: Fix | null) => void }>();

    const change = (next: PositionState) => {
        if (stopped) return;
        state = next;
        onChange(last, state);
    };

    const heard = (fix: Fix) => {
        if (stopped) return;
        listenOn();
        waiting.forEach(({ good, done }) => { if (good(fix)) done(fix); });
        if (!isBetterFix(last, fix)) return;
        last = fix;
        heardAt = Date.now();
        change('found');
    };

    const askOnce = async () => {
        if (asking || stopped) return;
        asking = true;
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
            const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('No position')), ONCE_MS); });
            heard(await Promise.race([source.once(), late]));
        } catch {
            if (state === 'found') change('lost');
        } finally {
            clearTimeout(timer);
            asking = false;
        }
    };

    const open = async (ask: boolean) => {
        if (subscription || opening || stopped) return;
        opening = true;
        try {
            const opened = await source.watch(heard, ask);
            if (stopped) opened.remove();
            else subscription = opened;
        } catch {
            if (!stopped && state !== 'found') change(last ? 'lost' : 'missing');
        } finally {
            opening = false;
        }
    };

    const listenOn = () => {
        clearTimeout(quiet);
        quiet = setTimeout(() => {
            if (!last) change('missing');
            void open(false);
            void askOnce();
            listenOn();
        }, QUIET_MS);
    };

    const next = (good: (fix: Fix) => boolean, within: number) => new Promise<Fix | null>(resolve => {
        const waiter = {
            good,
            done: (fix: Fix | null) => {
                clearTimeout(timer);
                waiting.delete(waiter);
                resolve(fix);
            },
        };
        const timer = setTimeout(() => {
            if (state === 'searching') change(last ? 'lost' : 'missing');
            waiter.done(null);
        }, within);
        waiting.add(waiter);
    });

    const begin = (ask: boolean) => {
        if (stopped) return;
        if (state !== 'found') change('searching');
        if (subscription) void askOnce();
        else void open(ask);
        listenOn();
    };

    return {
        /** Listens from here on, without anybody waiting for it */
        listen: () => begin(false),
        /** The position, or null when none can be had for a while */
        current: (): Promise<Fix | null> => {
            if (stopped) return Promise.resolve(null);
            if (last && state === 'found') return Promise.resolve(last);
            const first = next(() => true, QUIET_MS);
            begin(true);
            return first;
        },
        /** A position that is both fresh and good to this many metres, or null */
        precise: (metres: number): Promise<Fix | null> => {
            if (stopped) return Promise.resolve(null);
            if (last && last.accuracy <= metres && Date.now() - heardAt <= FRESH_MS) return Promise.resolve(last);
            const first = next(fix => fix.accuracy <= metres, ONCE_MS);
            begin(true);
            void askOnce();
            return first;
        },
        deny: (how: 'refused' | 'blocked') => change(how),
        stop: () => {
            stopped = true;
            clearTimeout(quiet);
            subscription?.remove();
            subscription = null;
            waiting.forEach(({ done }) => done(null));
        },
    };
};
