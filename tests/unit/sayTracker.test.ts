import { MARWA, SAFA, SayTracker, SayTrackerOptions } from '@/utils/sayTracker';
import { LatLon } from '@/utils/tawafTracker';

const LENGTH = 375;
const SEEDS = Array.from({ length: 8 }, (_, i) => i + 1);

interface Walk {
    options?: SayTrackerOptions;
    laps?: number;
    /** Meters. */
    length?: number;
    stride?: number;
    speed?: number;
    /** Meters already walked when counting starts. */
    begunAt?: number;
    wheelchair?: boolean;
    gyroscope?: boolean;
    location?: 'none' | 'good' | 'stuck' | 'useless';
    /** Something in a lap, once this share of it is walked. */
    midway?: { lap: number; at: number; act: (walker: Walker) => void };
    /** Right after the last lap. */
    afterwards?: (walker: Walker) => void;
    onSecond?: (tracker: SayTracker, walker: Walker) => void;
}

/** Walks one second at a time and hands each on to the tracker the way the phone would. */
class Walker {
    readonly tracker: SayTracker;
    /** Seconds. */
    time = 0;
    x = 0;
    done = 0;
    warned = false;
    /** Laps really finished and meters left in the lap being walked when each lap was announced. */
    announced: { done: number; left: number }[] = [];
    silent = false;
    /** How the phone is held against the walking direction. */
    held = 0;
    private heading = 0;
    private phone = 0;
    private paces = 0;
    private seed: number;
    private goal = 0;

    constructor(readonly walk: Walk, seed: number) {
        this.seed = seed * 7919;
        this.tracker = new SayTracker(walk.options);
        this.x = walk.begunAt ?? 0;
        const length = walk.length ?? LENGTH;
        const before = walk.options?.continuing ?? 0;
        if (before % 2) this.x = length - this.x;
        const laps = walk.laps ?? 7 - before;
        if (!walk.begunAt) this.stand(20);
        for (let lap = 1; lap <= laps; lap++) {
            const goal = (before + lap) % 2 ? length : 0;
            const { midway } = walk;
            if (midway?.lap === lap) {
                this.walkTo(this.x + (goal - this.x) * midway.at, goal);
                midway.act(this);
            }
            this.walkTo(goal, goal);
            this.done += 1;
            if (lap < laps) this.stand(10 + 50 * this.random());
        }
        if (walk.afterwards) walk.afterwards(this);
        else this.stand(300);
    }

    random() {
        this.seed = (this.seed * 48271) % 2147483647;
        return this.seed / 2147483647;
    }

    turnTo(heading: number) {
        const change = ((((heading - this.heading) % 360) + 540) % 360) - 180;
        for (let i = 0; i < 4; i++) {
            this.heading += change / 4;
            this.second(0.2);
        }
    }

    stand(seconds: number) {
        this.turnTo(this.heading + 90);
        for (let i = 0; i < seconds; i++) this.second(0);
    }

    walkTo(x: number, goal = this.goal) {
        this.goal = goal;
        const direction = Math.sign(x - this.x) || 1;
        this.turnTo(direction > 0 ? 0 : 180);
        const speed = (this.walk.speed ?? 1) * (0.95 + 0.1 * this.random());
        while ((x - this.x) * direction > 0) {
            this.x += direction * speed;
            this.second(speed);
        }
    }

    private second(meters: number) {
        const { tracker, walk } = this;
        this.time += 1;
        this.paces += walk.wheelchair ? 0 : meters / (walk.stride ?? 0.65);
        const steps = Math.floor(this.paces);
        this.paces -= steps;
        const phone = this.heading + this.held + 12 * (this.random() - 0.5);
        const turn = phone - this.phone;
        this.phone = phone;
        if (this.silent) return;
        if (walk.gyroscope !== false) this.note(tracker.addMotion(this.time * 1000, turn, steps, 1));
        const seen = this.seenAt();
        if (seen && this.time % 5 === 0) this.note(tracker.addLocation(this.time * 1000 + 300, seen.point, seen.accuracy));
        this.warned ||= tracker.doubtful;
        walk.onSecond?.(tracker, this);
    }

    private note(lap: { uncertain: boolean } | null) {
        if (!lap) return;
        this.announced.push({ done: this.done, left: Math.abs(this.goal - this.x) });
        this.warned ||= lap.uncertain;
    }

    private seenAt(): { point: LatLon; accuracy: number } | null {
        const { location = 'none' } = this.walk;
        if (location === 'none') return null;
        const x = { good: this.x, stuck: 120, useless: this.x + 400 * (this.random() - 0.5) }[location];
        const share = x / LENGTH;
        const point = {
            latitude: SAFA.latitude + share * (MARWA.latitude - SAFA.latitude),
            longitude: SAFA.longitude + share * (MARWA.longitude - SAFA.longitude),
        };
        return { point, accuracy: { good: 12, stuck: 10, useless: 90 }[location] };
    }
}

const walkAll = (walk: Walk) => SEEDS.map(seed => new Walker(walk, seed));
const counts = (walkers: Walker[]) => walkers.map(({ announced }) => announced.length);
/** The seventh lap was announced clearly before its end without a warning. */
const isWrongEnd = ({ announced, warned }: Walker) =>
    announced.length >= 7 && !warned && (announced[6].done < 6 || (announced[6].done === 6 && announced[6].left > 40));

describe('SayTracker', () => {
    it.each<[string, Walk]>([
        ['without any location', {}],
        ['with a good location', { location: 'good' }],
        ['with a location stuck at one place', { location: 'stuck' }],
        ['with a useless location', { location: 'useless' }],
        ['with short steps in a crowd', { stride: 0.45, speed: 0.5 }],
        ['with a phone that misses many steps', { stride: 0.95 }],
        ['in a wheelchair', { wheelchair: true }],
    ])('counts seven laps %s', (_, walk) => {
        const walkers = walkAll(walk);
        expect(counts(walkers)).toEqual(SEEDS.map(() => 7));
        expect(walkers.filter(isWrongEnd)).toHaveLength(0);
        // A warning that is always on says nothing
        expect(walkers.filter(({ warned }) => warned).length).toBeLessThan(SEEDS.length / 2);
    });

    it('announces laps soon after the hill, not on the way to it', () => {
        for (const { announced } of walkAll({ location: 'good' })) {
            announced.forEach(({ done }, i) => expect(done).toBe(i + 1));
        }
    });

    it.each([1, 2, 3, 4, 5, 6])('goes on from %i laps', continuing => {
        expect(counts(walkAll({ options: { continuing } }))).toEqual(SEEDS.map(() => 7 - continuing));
    });

    it('does not announce the seventh lap to someone who stops after six or walks on a little', () => {
        const stays = walkAll({ laps: 6, afterwards: walker => walker.stand(1200) });
        const goesOn = walkAll({
            laps: 6,
            afterwards: walker => {
                walker.walkTo(150);
                walker.stand(900);
            },
        });
        expect(counts([...stays, ...goesOn])).toEqual([...SEEDS, ...SEEDS].map(() => 6));
    });

    it('warns when the seventh lap may be wrong', () => {
        const straightOn = walkAll({ laps: 6, afterwards: walker => walker.walkTo(800) });
        const returned = walkAll({
            laps: 6,
            afterwards: walker => {
                walker.walkTo(180);
                walker.walkTo(0);
                walker.stand(900);
            },
        });
        for (const walker of [...straightOn, ...returned]) expect(walker.announced.length < 7 || walker.warned).toBe(true);
    });

    it('does not take a phone put back the other way round for a hill', () => {
        const walkers = walkAll({ midway: { lap: 3, at: 0.5, act: walker => (walker.held += 180) } });
        expect(counts(walkers)).toEqual(SEEDS.map(() => 7));
    });

    it('waits through a long prayer in the middle of a lap', () => {
        const walkers = walkAll({ midway: { lap: 4, at: 0.4, act: walker => walker.stand(1200) } });
        expect(counts(walkers)).toEqual(SEEDS.map(() => 7));
    });

    it('copes with walking back for someone', () => {
        const walkers = walkAll({ midway: { lap: 4, at: 0.6, act: walker => walker.walkTo(walker.x + 60) } });
        expect(counts(walkers).filter(count => count === 7).length).toBeGreaterThanOrEqual(SEEDS.length - 1);
        expect(walkers.filter(isWrongEnd)).toHaveLength(0);
    });

    it('warns after a long silence of the sensors', () => {
        const silence = (walker: Walker) => {
            walker.silent = true;
            walker.walkTo(walker.done % 2 ? 40 : LENGTH - 40);
            walker.stand(200);
            walker.silent = false;
        };
        for (const { warned } of walkAll({ midway: { lap: 3, at: 0.2, act: silence } })) expect(warned).toBe(true);
    });

    it('says so when the phone sends no motion', () => {
        for (const { announced, warned } of walkAll({ gyroscope: false, location: 'good' })) {
            expect(announced).toHaveLength(0);
            expect(warned).toBe(true);
        }
    });

    it('counts a first lap that had begun before when told so', () => {
        const walkers = walkAll({ begunAt: 150, options: { start: 'firstLap' } });
        expect(counts(walkers)).toEqual(SEEDS.map(() => 7));
    });

    it.each([60, 100, 400])('can be tried out on a path of %i m', length => {
        expect(counts(walkAll({ length, options: { anywhere: true } }))).toEqual(SEEDS.map(() => 7));
    });

    it('moves along with corrections by hand and drops the doubt', () => {
        let presses = 0;
        const walkers = walkAll({
            onSecond: (tracker, { done, x, announced }) => {
                // Presses at the hill, before the lap is announced
                if (done === 1 && x > LENGTH - 1 && announced.length === 0) {
                    presses += 1;
                    tracker.doubtful = true;
                    tracker.addedByHand();
                    expect(tracker.doubtful).toBe(false);
                    announced.push({ done, left: 0 });
                }
            },
        });
        expect(presses).toBe(SEEDS.length);
        expect(counts(walkers)).toEqual(SEEDS.map(() => 7));
    });

    it('undoes a lap added or taken back by mistake', () => {
        const mistaken = (first: 'addedByHand' | 'removedByHand', second: 'addedByHand' | 'removedByHand') =>
            walkAll({
                midway: {
                    lap: 3,
                    at: 0.5,
                    act: ({ tracker }) => {
                        tracker[first]();
                        tracker[second]();
                    },
                },
            });
        expect(counts(mistaken('addedByHand', 'removedByHand'))).toEqual(SEEDS.map(() => 7));
        expect(counts(mistaken('removedByHand', 'addedByHand'))).toEqual(SEEDS.map(() => 7));
    });

    it('ignores broken values and survives a clock that jumps', () => {
        let jumped = false;
        const walkers = walkAll({
            onSecond: (tracker, { time }) => {
                tracker.addMotion(NaN, 1, 1, 1);
                tracker.addMotion(time * 1000, NaN, 1, 1);
                tracker.addLocation(time * 1000, { latitude: NaN, longitude: 39 }, 5);
                tracker.addLocation(time * 1000, { latitude: 0, longitude: 0 }, -1);
            },
        });
        expect(counts(walkers)).toEqual(SEEDS.map(() => 7));
        const [{ tracker }] = walkAll({
            laps: 2,
            onSecond: (current, { time }) => {
                if (time === 500) jumped = current.addMotion(10 * 3_600_000, 0, 1, 1) === null;
            },
        });
        expect(jumped).toBe(true);
        expect(tracker.doubtful).toBe(true);
    });

    it('notices when the walker is far away', () => {
        const tracker = new SayTracker();
        for (let i = 0; i <= 70; i++) tracker.addLocation(i * 1000, { latitude: 41, longitude: 29 }, 10);
        expect(tracker.farSince).toBe(0);
        expect(tracker.position).toBeNull();
    });
});
