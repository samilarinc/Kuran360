import { LAPS, LatLon } from '@/utils/tawafTracker';

/**
 * Counts the crossings between Safa and Marwa from the phone's motion, with the location as a hint.
 *
 * Motion gives a list of bends: places, in steps walked, where the walking direction changed or the walker stood still.
 * A turn at a hill looks like a half turn after about as many steps as the person's other legs, but the phone being
 * taken out, put back the other way round or silent for a while hides some turns and fakes others. So no bend is judged
 * on its own. For a range of leg lengths (in steps) every way of laying legs over the bends is weighed: how well its
 * legs match that length and how much its hills look like hills. All ways together say how likely it is that k laps are
 * finished, and later legs put right what an earlier bend left open. A lap is announced once it is likely enough.
 */

export interface SayLap {
    /** The count is worth checking. */
    uncertain: boolean;
}

export type SayStatus =
    /** Nothing to go by yet. */
    | 'waiting'
    /** Probably still on the way to Safa. */
    | 'beforeStart'
    | 'walking'
    /** Walked out of the walkway: nothing is counted until the walker is back. */
    | 'away';

export interface SayTrackerOptions {
    /** Laps already done. */
    continuing?: number;
    /** Where the walker says they are on starting a new sa'y: at Safa, or already walking the first lap. */
    start?: 'safa' | 'firstLap';
    /** For trying it out on any straight path of 60 m or more, beginning at one end. */
    anywhere?: boolean;
}

export const SAFA: LatLon = { latitude: 21.4217996, longitude: 39.8274307 };
export const MARWA: LatLon = { latitude: 21.4251754, longitude: 39.8271276 };

const M_PER_LATITUDE = 110_574;
const M_PER_LONGITUDE = 111_320 * Math.cos((SAFA.latitude * Math.PI) / 180);
const TO_MARWA = {
    east: (MARWA.longitude - SAFA.longitude) * M_PER_LONGITUDE,
    north: (MARWA.latitude - SAFA.latitude) * M_PER_LATITUDE,
};
const LENGTH_M = Math.hypot(TO_MARWA.east, TO_MARWA.north);
const HALF_WIDTH_M = 25;

// ---- Bends ----
/** Farther off the course than this is a change of direction, not looking around or a swinging bag. */
const COURSE_DEG = 50;
/** A new direction counts once it was held this long: the phone in use for a moment doesn't. */
const HELD_DEG = 40;
const HELD_SECONDS = 12;
const HELD_STEPS = 30;
/** Steps per second, averaged over about 10 s: some phones report their steps in batches. */
const WALKING_RATE = 0.35;
/** Averaged over about 25 s: a rolling wheelchair shakes the phone now and then. */
const SET_OFF_RATE = 0.45;
const USUAL_CADENCE = 1.3;
/** Faster than a walker turns: the phone was turned. */
const PHONE_TURN_DEG = 130;
const GAP_SECONDS = 3;
/** Bends this close (steps) may be one turn in several parts. */
const ONE_TURN_STEPS = 100;
const ONE_TURN_STEPS_ANYWHERE = 40;

// ---- Legs ----
/** Expected steps of a leg: 375 m at 0.66 m. Phones miss steps far more often than they make them up. */
const LEG_STEPS = 570;
const LEG_SPREAD_BELOW = 0.45;
const LEG_SPREAD_ABOVE = 0.2;
/** Seconds in a wheelchair times this are taken for steps, which puts its usual speeds on the same scale. */
const WHEEL_PACE = 2;
const WHEEL_SPREAD = 0.35;
const LENGTHS = Array.from({ length: 20 }, (_, i) => 255 * 1.1 ** i);
const LENGTHS_ANYWHERE = Array.from({ length: 20 }, (_, i) => 60 * 1.12 ** i);
/** How much one person's legs differ, as a share of the leg, and how many are longer for Zamzam, a rest or another floor. */
const LEG_DEVIATION = 0.07;
const DETOUR_SHARE = 0.15;
const DETOUR_DEVIATION = 0.25;
/** Going back in mid-leg and turning again. */
const TURNED_BACK = 0.03;
const LONGEST_TURN_BACK = 0.75;
/** A hill without any bend. More likely when motion was silent for a while in that leg. */
const UNSEEN_HILL = 0.03;
const UNSEEN_HILL_IN_GAP = 0.3;
const UNSEEN_HILL_IN_LONG_GAP = 0.8;
const LONG_GAP_SECONDS = 40;
/** The steps walked in a gap are a guess, off by about this share when the walker walked or stood as it began. */
const GAP_ERROR_WALKING = 0.25;
const GAP_ERROR_STANDING = 0.5;
/** After a gap this long nobody knows the lap: counting goes on from the count as it is. */
const LOST_SECONDS = 1200;
/** Silent for this long in all, the count is worth checking. */
const BLIND_SECONDS = 300;
/** After the last lap many walk on or out without turning back. */
const UNSEEN_END = 0.35;

// ---- Location ----
/** Indoors a location is often far off or stuck near one place, whatever accuracy it claims: it only shifts the balance. */
const LOCATION_TRUST = 0.5;
const MAX_ACCURACY_M = 100;
const MIN_ERROR_M = 30;
const FAIR_ACCURACY_M = 60;
const GOOD_ACCURACY_M = 20;
const INSIDE_M = 20;
/** Good locations this far outside, reached by walking and not by a jump, mean the walker has left. */
const LEFT_M = 80;
const LEFT_STEPS = 70;
const FAR_M = 300;
const FAR_AFTER_MS = 60_000;
const NO_MOTION_MS = 300_000;

// ---- Announcing ----
const LIKELY = 0.75;
const LAST_LIKELY = 0.95;
const RATHER_LIKELY = 0.6;
/** Seconds after which a lap that stays only rather likely is announced too. */
const WAIT_SECONDS = 60;
const LAST_WAIT_SECONDS = 120;
const LAST_SURE = 0.93;
/** Straight on for this share of a leg up to now: the last lap has no end to go by. */
const NO_END = 0.6;
/** A bend is a clear turn of the body from this on. */
const CLEAR_TURN = 5;
/** Another lap being this likely for this many seconds without being announced makes the count worth checking. */
const OPEN = 0.35;
const OPEN_SECONDS = 420;
/** Adding a lap this soon after taking one back undoes that. */
const UNDO_STEPS = 60;

const wrap180 = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
/** Density of the normal distribution. */
const bell = (x: number, deviation: number) => Math.exp(-0.5 * (x / deviation) ** 2) / (deviation * Math.sqrt(2 * Math.PI));
/** Share of the normal distribution above z (Abramowitz and Stegun 26.2.17). */
const above = (z: number): number => {
    if (z < 0) return 1 - above(-z);
    const t = 1 / (1 + 0.2316419 * z);
    return bell(z, 1) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
};

// Tables by hundredths of a leg, for legs whose length is uncertain by these shares more than usual (after a gap)
const BLURS = [0, 0.1, 0.2, 0.35];
const RATIOS = Array.from({ length: 400 }, (_, i) => i / 100 - 1);
const LEG_DENSITY = BLURS.map(blur => {
    const deviation = Math.hypot(LEG_DEVIATION, blur);
    return RATIOS.map(
        more => (1 - DETOUR_SHARE) * bell(more, deviation) + (more > 0 ? DETOUR_SHARE * 2 * bell(more, DETOUR_DEVIATION) : 0),
    );
});
const LEG_LONGER = BLURS.map(blur => {
    const deviation = Math.hypot(LEG_DEVIATION, blur);
    return RATIOS.map(
        more => (1 - DETOUR_SHARE) * above(more / deviation) + DETOUR_SHARE * (more > 0 ? 2 * above(more / DETOUR_DEVIATION) : 1),
    );
});
const hundredth = (ratio: number) => Math.max(0, Math.min(RATIOS.length - 1, Math.round(ratio * 100)));
const blurFor = (error: number) => (error < 0.05 ? 0 : error < 0.15 ? 1 : error < 0.27 ? 2 : 3);
const legDensity = (ratio: number, blur = 0) => LEG_DENSITY[blur][hundredth(ratio)];
/** Share of the legs that are longer than this. */
const legLonger = (ratio: number, blur = 0) => LEG_LONGER[blur][hundredth(ratio)];

interface Place {
    /** Meters from Safa towards Marwa. */
    along: number;
    /** Meters outside the walkway's sides. */
    aside: number;
    error: number;
}

/** Off the course or standing, not yet walking steadily again. Places are in steps walked. */
interface Unsettled {
    at: number;
    angle: number;
    heldSeconds: number;
    heldFrom: number;
    phoneTurned: boolean;
    gapSeconds: number;
    stillSeconds: number;
    gapError: number;
}

/** How many times likelier what was seen is if this is a hill, a turn in mid-leg or the hill of the start than if it is nothing. */
interface Evidence {
    hill: number;
    turn: number;
    start: number;
}

interface Bend extends Evidence {
    at: number;
    /** Where the next leg begins. */
    exit: number;
    courseBefore: number;
    gapSeconds: number;
    /** `gapError` of the tracker here. */
    gapError: number;
    place: Place | null;
    /** weights[i][k]: all ways in which k laps end exactly here, with legs of lengths[i]. */
    weights: Float64Array[];
}

export class SayTracker {
    /** Something since the start, or since the latest correction by hand, makes the count worth checking. */
    doubtful = false;
    /** Since when the walker has been far from the walkway. */
    farSince: number | null = null;

    private readonly anywhere: boolean;
    /** Goes on from a count, so the first leg may have begun anywhere. */
    private continuing: boolean;
    private readonly lengths: number[];
    private announced: number;
    /** Laps done before the first leg that was followed. */
    private before: number;

    private heading = 0;
    private smoothed = 0;
    private course: number | null = null;
    private stepRate = 0;
    private slowStepRate = 0;
    private cadence = USUAL_CADENCE;
    private walked = 0;
    /** false: no steps so far, so a wheelchair, or someone who hasn't set off. */
    private onFoot = false;
    private unsettled: Unsettled | null = null;
    private bends: Bend[] = [];
    private turnsBack: { from: number; steps: number; likelihood: number }[] = [];
    private lastMotion: number | null = null;
    private seconds = 0;
    /** How many of the steps in `walked` may be wrong because of gaps. */
    private gapError = 0;
    private blindSeconds = 0;

    private startedAt = 0;
    /** The first lap begins at `startedAt` for certain. */
    private startKnown: boolean;
    /** The first lap had begun before `startedAt` for certain. */
    private inFirstLap: boolean;
    /** The user took back a first lap: that was the way to Safa. */
    private wasApproach = false;
    /** Steps walked when last seen in the mosque, on the way to Safa. */
    private inMosqueAt: number | null = null;
    private fromMosque: boolean | null = null;
    private earlyLocations = 0;

    private place: Place | null = null;
    private firstLocation: number | null = null;
    private farFrom: number | null = null;
    private insideAt = 0;
    /** How likely the last lap was finished when last seen on the walkway. */
    private finishedInside = 0;
    private wentOut: 'no' | 'walked' | 'jumped' = 'no';

    /** chance[k]: how likely it is that k laps are finished. */
    private chance: number[] = [];
    /** How much each leg length contributes; hopeless ones are looked at only now and then. */
    private share: number[];
    /** Steps walked when the user took a lap back and all later ones moved along. */
    private takenBackAt: number | null = null;
    private toSafa = 0;
    private legDone = 0;
    private likelySeconds = 0;
    private openSeconds = 0;

    constructor({ continuing = 0, anywhere = false, start }: SayTrackerOptions = {}) {
        this.anywhere = anywhere;
        this.continuing = continuing > 0;
        this.startKnown = anywhere || (start === 'safa' && !continuing);
        this.inFirstLap = start === 'firstLap' && !this.startKnown && !continuing;
        this.before = this.announced = continuing;
        this.lengths = anywhere ? LENGTHS_ANYWHERE : LENGTHS;
        this.share = this.lengths.map(() => 0);
    }

    get canBegin() {
        return !this.continuing && !this.announced;
    }

    get status(): SayStatus {
        if (this.away) return 'away';
        if (!this.chance.length) return 'waiting';
        return this.toSafa > 0.5 ? 'beforeStart' : 'walking';
    }

    /** 0 at Safa, 1 at Marwa; null while unknown. */
    get position(): number | null {
        if (!this.chance.length || this.away) return null;
        return this.likeliest % 2 ? 1 - this.legDone : this.legDone;
    }

    private get away() {
        return this.wentOut === 'walked' && !this.fromMosque;
    }

    private get likeliest() {
        return this.chance.indexOf(Math.max(...this.chance));
    }

    /** The user says that they stand at Safa and begin now. */
    beginAtStart() {
        if (!this.canBegin) return;
        this.trustCount();
        this.forget();
        this.startedAt = this.walked;
        this.startKnown = true;
        this.inFirstLap = this.wasApproach = false;
        this.inMosqueAt = null;
        this.weigh();
    }

    addedByHand() {
        if (this.announced >= LAPS) return;
        this.announced += 1;
        // Late in a leg it is the lap about to be detected; otherwise one was missed, and all later ones move along
        const undoes = this.takenBackAt !== null && this.walked - this.takenBackAt < UNDO_STEPS;
        if (undoes || (this.likeliest < this.announced && this.legDone < 0.6)) this.moveCount(1);
        this.takenBackAt = null;
        this.trustCount();
    }

    removedByHand() {
        if (this.announced <= 0) return;
        if (sum(this.chance.slice(this.announced)) > 0.5) {
            this.moveCount(-1);
            this.takenBackAt = this.walked;
        }
        this.announced -= 1;
        this.trustCount();
    }

    /** Never ends a lap itself: only the walking does */
    addLocation(time: number, { latitude, longitude }: LatLon, accuracy: number): undefined {
        if (![time, latitude, longitude].every(Number.isFinite) || !(accuracy >= 0)) return;
        this.firstLocation ??= time;
        // Phones without a gyroscope send no motion at all
        if (time - (this.lastMotion ?? this.firstLocation) > NO_MOTION_MS) this.doubtful = true;
        if (this.anywhere) return;

        const north = (latitude - SAFA.latitude) * M_PER_LATITUDE;
        const east = (longitude - SAFA.longitude) * M_PER_LONGITUDE;
        const along = (east * TO_MARWA.east + north * TO_MARWA.north) / LENGTH_M;
        const across = (east * TO_MARWA.north - north * TO_MARWA.east) / LENGTH_M;
        const aside = Math.max(0, Math.abs(across) - HALF_WIDTH_M);
        const outside = Math.hypot(Math.max(0, -along - INSIDE_M, along - LENGTH_M - INSIDE_M), aside);

        if (this.walked - this.startedAt < LEG_STEPS / 2) this.earlyLocations += 1;
        if (accuracy <= MAX_ACCURACY_M) {
            this.place = { along, aside, error: Math.max(MIN_ERROR_M, accuracy) };
            if (Math.hypot(along - LENGTH_M / 2, across) - accuracy > FAR_M) {
                this.farFrom ??= time;
                if (time - this.farFrom > FAR_AFTER_MS) this.farSince ??= this.farFrom;
            } else {
                this.farFrom = null;
                this.farSince = null;
            }
        }
        if (accuracy <= FAIR_ACCURACY_M && outside < INSIDE_M) {
            this.insideAt = this.walked;
            this.finishedInside = this.chance[LAPS] ?? 0;
            this.wentOut = 'no';
        }
        if (accuracy <= GOOD_ACCURACY_M) {
            // The Kaaba is on the walkway's west side
            this.fromMosque ??= across < -60;
            if (outside < INSIDE_M) this.fromMosque = false;
            else if (this.fromMosque && !this.announced) this.inMosqueAt = this.walked;
            if (outside > LEFT_M && this.wentOut === 'no') this.wentOut = this.walked - this.insideAt > LEFT_STEPS ? 'walked' : 'jumped';
        }
    }

    /** `turn`: degrees counterclockwise around the vertical over `seconds`. Times in milliseconds. */
    addMotion(time: number, turn: number, steps: number, seconds: number): SayLap | null {
        if (![time, turn, steps, seconds].every(Number.isFinite)) return null;
        const missed = this.lastMotion === null ? 0 : (time - this.lastMotion) / 1000 - seconds;
        this.lastMotion = Math.max(time, this.lastMotion ?? time);
        this.heading += turn;
        this.smoothed += (this.heading - this.smoothed) * 0.35;
        this.course ??= this.heading;
        const walking = !this.onFoot || this.stepRate > WALKING_RATE;
        if (missed > GAP_SECONDS) this.passGap(missed, walking);
        this.stepRate += (steps - this.stepRate) * 0.1;
        if (this.stepRate > SET_OFF_RATE) this.cadence += (this.stepRate - this.cadence) * 0.02;
        if (!this.onFoot) {
            this.slowStepRate += (steps - this.slowStepRate) * 0.04;
            if (this.slowStepRate > SET_OFF_RATE) this.setOff();
        }
        this.walked += this.onFoot ? steps : seconds * WHEEL_PACE;

        const off = wrap180(this.smoothed - this.course);
        if (Math.abs(off) > COURSE_DEG || !walking) this.unsettle();
        if (!this.unsettled) this.course += off * 0.04;
        else if (this.hasSettled(this.unsettled, turn, walking)) this.endBend(this.unsettled);
        this.seconds += 1;
        if (this.seconds % 5 === 0) this.weigh();
        return this.announce();
    }

    private passGap(seconds: number, walking: boolean) {
        this.blindSeconds += seconds;
        if (this.blindSeconds > BLIND_SECONDS) this.doubtful = true;
        if (seconds > LOST_SECONDS) {
            this.startAnew();
            return;
        }
        this.unsettle().gapSeconds += seconds;
        const pace = this.onFoot ? this.cadence : WHEEL_PACE;
        // Whoever stood when the silence began has probably gone on after a while
        const guess = pace * (walking ? seconds : 0.8 * Math.max(0, seconds - LONG_GAP_SECONDS));
        this.walked += guess;
        this.gapError += (walking ? GAP_ERROR_WALKING : GAP_ERROR_STANDING) * guess;
    }

    /** Lost track: only the count itself is still known. */
    private startAnew() {
        this.forget();
        this.doubtful = true;
        this.before = this.announced;
        this.continuing = this.announced > 0;
        this.startKnown = this.inFirstLap = this.wasApproach = false;
        this.startedAt = this.walked;
        this.inMosqueAt = null;
        this.chance = [];
        this.legDone = 0;
    }

    private trustCount() {
        this.doubtful = false;
        this.openSeconds = this.likelySeconds = this.blindSeconds = 0;
    }

    private forget() {
        this.bends = [];
        this.turnsBack = [];
        this.unsettled = null;
        this.share.fill(1);
    }

    private setOff() {
        this.onFoot = true;
        this.forget();
        this.course = this.smoothed;
        this.walked = this.startedAt = this.insideAt = this.gapError = 0;
        if (this.inMosqueAt !== null) this.inMosqueAt = 0;
    }

    private unsettle() {
        this.unsettled ??= {
            at: this.walked,
            angle: this.smoothed,
            heldSeconds: 0,
            heldFrom: this.walked,
            phoneTurned: false,
            gapSeconds: 0,
            stillSeconds: 0,
            gapError: this.gapError,
        };
        return this.unsettled;
    }

    private hasSettled(now: Unsettled, turn: number, walking: boolean) {
        if (Math.abs(turn) > PHONE_TURN_DEG) now.phoneTurned = true;
        if (!walking) {
            now.stillSeconds += 1;
            now.heldSeconds = 0;
            return false;
        }
        const off = wrap180(this.smoothed - now.angle);
        if (now.heldSeconds === 0 || Math.abs(off) > HELD_DEG) {
            now.angle = this.smoothed;
            now.heldSeconds = 1;
            now.heldFrom = this.walked;
        } else {
            now.heldSeconds += 1;
            now.angle += off / Math.min(now.heldSeconds, 10);
        }
        return now.heldSeconds >= HELD_SECONDS && this.walked - now.heldFrom >= HELD_STEPS;
    }

    private endBend(from: Unsettled) {
        const courseBefore = this.course!;
        const change = Math.abs(wrap180(from.angle - courseBefore));
        this.course = from.angle;
        this.unsettled = null;
        if (change >= COURSE_DEG || from.stillSeconds >= 8 || from.gapSeconds) this.addBend(from, courseBefore, change);
        this.weigh();
    }

    private pauseEvidence(stillSeconds: number) {
        if (!this.onFoot) return 1;
        if (stillSeconds < 8) return 0.4;
        return stillSeconds < 25 ? 2 : 3.5;
    }

    /** The shares are estimates: about one bend that means nothing per leg, and a phone put back differently at a third of the hills. */
    private evidence(from: Unsettled, change: number): Evidence {
        const reversed = 2 * bell(180 - change, 25);
        const same = 2 * bell(change, 25);
        const any = 1 / 180;
        // What the phone turned during a gap is lost
        const lost = from.gapSeconds ? Math.min(0.9, 0.3 + from.gapSeconds / 60) : 0;
        const likelihood = (reversedShare: number, sameShare: number) =>
            (1 - lost) * (reversedShare * reversed + sameShare * same + (1 - reversedShare - sameShare) * any) + lost * any;
        const nothing = likelihood(0.1, 0.4);
        const pause = this.pauseEvidence(from.stillSeconds) / nothing;
        const body = from.phoneTurned ? 0.3 : 1.5;
        return {
            hill: pause * body * likelihood(0.7, 0.12),
            turn: (body * likelihood(1, 0)) / nothing,
            start: pause * likelihood(0.6, 0.1),
        };
    }

    private addBend(from: Unsettled, courseBefore: number, change: number) {
        const { gapSeconds } = from;
        const exit = (from.at + from.heldFrom) / 2;
        // A hill passed in the silence may be anywhere in it
        const at = gapSeconds > LONG_GAP_SECONDS ? exit : from.at;
        const oneTurn = this.anywhere ? ONE_TURN_STEPS_ANYWHERE : ONE_TURN_STEPS;
        const evidence = this.evidence(from, change);
        for (let j = this.bends.length - 1; j >= 0 && at - this.bends[j].exit < oneTurn; j--) {
            const whole = this.evidence(from, Math.abs(wrap180(from.angle - this.bends[j].courseBefore)));
            evidence.hill = Math.max(evidence.hill, whole.hill * 0.7);
            evidence.start = Math.max(evidence.start, whole.start * 0.7);
        }
        const gapError = (from.gapError + this.gapError) / 2;
        const bend: Bend = { ...evidence, at, exit, courseBefore, gapSeconds, gapError, place: this.place, weights: [] };
        bend.weights = this.lengths.map((length, i) => this.weightsAt(bend, length, i));
        this.bends.forEach((earlier, j) => {
            const steps = at - earlier.at;
            const likelihood = earlier.turn * bend.turn;
            if (steps < LEG_STEPS && likelihood > 0.3) this.turnsBack.push({ from: j, steps, likelihood });
        });
        this.bends.push(bend);
    }

    private nearness(place: Place, along: number) {
        const distance = Math.hypot(place.along - along, place.aside);
        return 1 - LOCATION_TRUST + LOCATION_TRUST * LENGTH_M * bell(distance, place.error);
    }

    /** Even laps end at Safa, odd ones at Marwa. */
    private atHill(place: Place | null, lap: number) {
        return place ? this.nearness(place, lap % 2 ? LENGTH_M : 0) : 1;
    }

    private unseenHill(afterBend: number) {
        let silent = this.unsettled?.gapSeconds ?? 0;
        for (let j = afterBend + 1; j < this.bends.length; j++) silent = Math.max(silent, this.bends[j].gapSeconds);
        return silent > LONG_GAP_SECONDS ? Math.min(UNSEEN_HILL_IN_LONG_GAP, UNSEEN_HILL_IN_GAP + silent / 400) : UNSEEN_HILL;
    }

    // The first leg may have begun before counting did: `late` is how often, `from` the least that is left of it then
    private get firstLegStart() {
        if (this.startKnown) return { late: 0, from: 0 };
        if (this.inFirstLap) return { late: 0.8, from: 0.2 };
        return this.continuing ? { late: 0.55, from: 0.1 } : { late: 0.2, from: 0.6 };
    }

    private firstDensity(ratio: number, blur: number) {
        const { late, from } = this.firstLegStart;
        return (1 - late) * legDensity(ratio, blur) + (ratio > from && ratio < 1 ? late / (1 - from) : 0);
    }

    private firstLonger(ratio: number, blur: number) {
        const { late, from } = this.firstLegStart;
        return (1 - late) * legLonger(ratio, blur) + late * Math.max(0, Math.min(1, (1 - ratio) / (1 - from)));
    }

    /** How likely the first leg had begun, or began without any bend, when counting started. */
    private get begunShare() {
        if (this.startKnown || this.inFirstLap) return 1;
        if (this.wasApproach) return 0;
        if (this.continuing) return 0.75;
        return this.inMosqueAt === null ? 0.45 : 0.05;
    }

    /** Otherwise: how likely its hill comes after this part of a leg, from a few steps away or from the mosque. */
    private approachDensity(ratio: number) {
        if (this.startKnown || this.inFirstLap || ratio < 0) return 0;
        const near = ratio < 0.15 ? 1 / 0.15 : 0;
        if (this.continuing) return 0.25 * near;
        if (this.inMosqueAt !== null) return ratio < 0.8 ? 1.2 : 0;
        const fromMosque = ratio < 0.8 ? 0.35 / 0.8 : ratio < 1.3 ? 0.1 : 0;
        // Outside the location is good, so it would have been seen
        return 0.2 * near + fromMosque * (this.earlyLocations > 20 ? 0.15 : 1);
    }

    private get approachFrom() {
        return this.inMosqueAt ?? this.startedAt;
    }

    private weightsAt(bend: Bend, length: number, i: number) {
        const weights = new Float64Array(LAPS + 1);
        const addLegs = (laps: ArrayLike<number>, share: number, exit: number, j: number, density: typeof legDensity) => {
            const ratio = (bend.at - exit) / length;
            if (ratio < 0.05 || ratio > 3) return;
            const error = (bend.gapError - (j < 0 ? 0 : this.bends[j].gapError)) / length;
            const blur = blurFor(error);
            let one = density(ratio, blur);
            for (const { from, steps, likelihood } of this.turnsBack) {
                if (from > j && steps < LONGEST_TURN_BACK * length)
                    one += TURNED_BACK * likelihood * density(ratio - (2 * steps) / length, blur);
            }
            const two = (this.unseenHill(j) * legDensity(ratio / 2, blurFor(error / 2))) / 2;
            for (let k = this.before; k < LAPS; k++) {
                if (!laps[k]) continue;
                weights[k + 1] += share * laps[k] * one;
                if (k + 2 <= LAPS) weights[k + 2] += share * laps[k] * two;
            }
        };
        addLegs(this.startLaps, this.begunShare, this.startedAt, -1, (ratio, blur = 0) => this.firstDensity(ratio, blur));
        this.bends.forEach((earlier, j) => {
            if (bend.at - earlier.exit >= length / 2) addLegs(earlier.weights[i], 1, earlier.exit, j, legDensity);
        });
        for (let k = 0; k <= LAPS; k++) weights[k] *= bend.hill * this.atHill(bend.place, k);
        weights[this.before] +=
            bend.start * this.atHill(bend.place, this.before) * this.approachDensity((bend.at - this.approachFrom) / length);
        return weights;
    }

    private get startLaps() {
        return Array.from({ length: LAPS + 1 }, (_, k) => (k === this.before ? 1 : 0));
    }

    private lengthPrior(length: number) {
        if (this.anywhere) return 1;
        const spread = !this.onFoot ? WHEEL_SPREAD : length < LEG_STEPS ? LEG_SPREAD_BELOW : LEG_SPREAD_ABOVE;
        return Math.exp(-0.5 * (Math.log(length / LEG_STEPS) / spread) ** 2);
    }

    /** Works out `chance`: every way up to its latest hill, and what the steps since then say about the leg going on. */
    private weigh() {
        const all = this.seconds % 60 === 0 || !this.chance.length;
        const total = new Array<number>(LAPS + 1).fill(0);
        const done = new Array<number>(LAPS + 1).fill(0);
        let toSafa = 0;
        const { unsettled } = this;
        const still = unsettled?.stillSeconds ?? 0;
        // Standing now, with no direction to go by yet
        const pause = still >= 10 ? this.pauseEvidence(still) * Math.min(2, 0.5 + still / 40) : 0;
        const longest = this.lengths[this.lengths.length - 1];
        const firstRecent = this.bends.findIndex(({ exit }) => this.walked - exit < 3 * longest);
        const recent = firstRecent < 0 ? this.bends.length : firstRecent;

        const goOn = (laps: ArrayLike<number>, share: number, length: number, exit: number, j: number) => {
            total[LAPS] += share * laps[LAPS];
            const ratio = (this.walked - exit) / length;
            if (ratio > 3) return;
            const first = j < 0;
            const blur = blurFor((this.gapError - (first ? 0 : this.bends[j].gapError)) / length);
            const longer = (r: number) => (first ? this.firstLonger(r, blur) : legLonger(r, blur));
            const past = 1 - longer(ratio);
            let same = longer(ratio);
            for (let p = Math.max(j + 1, recent); p < this.bends.length; p++) {
                const back = (this.bends[p].at - exit) / length;
                if (this.bends[p].turn > 0.5 && ratio < 2 * back) same += TURNED_BACK * this.bends[p].turn * longer(back);
            }
            for (const { from, steps, likelihood } of this.turnsBack) {
                if (from <= j || steps > LONGEST_TURN_BACK * length) continue;
                same += TURNED_BACK * likelihood * longer(Math.max(0, ratio - (2 * steps) / length));
            }
            let resting = 0;
            if (pause) {
                const at = (unsettled!.at - exit) / length;
                resting = pause * (first ? this.firstDensity(at, blur) : legDensity(at, blur));
            }
            const unseen = past * this.unseenHill(j) * legLonger(ratio - 1, blur);
            const seen = (k: number, part: number) =>
                first || !this.place ? 1 : (1 + this.nearness(this.place, LENGTH_M * (k % 2 ? 1 - part : part))) / 2;
            for (let k = this.before; k < LAPS; k++) {
                if (!laps[k]) continue;
                const weight = share * laps[k];
                const part = Math.min(1, ratio);
                const here = weight * same * seen(k, part);
                total[k] += here;
                done[k] += here * part;
                const passed = k + 1 === LAPS ? past * UNSEEN_END : unseen * seen(k, Math.max(0, 2 - ratio));
                total[k + 1] += weight * (passed + (resting && resting * this.atHill(this.place, k + 1)));
            }
        };

        const { startLaps, begunShare } = this;
        this.lengths.forEach((length, i) => {
            const prior = this.lengthPrior(length);
            if (prior < 1e-4 || (!all && this.share[i] < 1e-4)) {
                this.share[i] = 0;
                return;
            }
            const others = sum(total);
            goOn(startLaps, prior * begunShare, length, this.startedAt, -1);
            for (let j = recent; j < this.bends.length; j++) goOn(this.bends[j].weights[i], prior, length, this.bends[j].exit, j);
            if (!this.startKnown) {
                const approached = (this.walked - this.approachFrom) / length / (this.continuing ? 0.15 : 0.8);
                toSafa += prior * (1 - begunShare) * Math.max(0.002, 1 - approached);
            }
            this.share[i] = sum(total) - others;
        });

        // Walked on far too long without anything like a hill
        if (sum(total) === 0 && this.walked - this.approachFrom > 3 * longest) {
            this.startAnew();
            return;
        }
        total[this.before] += toSafa;
        const whole = sum(total) || 1;
        this.share = this.share.map(share => share / whole);
        this.chance = total.map(weight => weight / whole);
        this.toSafa = toSafa / whole;
        const k = this.likeliest;
        this.legDone = k === LAPS ? 0 : done[k] / (total[k] || 1);
    }

    private moveCount(by: 1 | -1) {
        if (by > 0 && this.wasApproach) this.wasApproach = false;
        else if (this.before + by < 0) this.wasApproach = true;
        else this.before += by;
        for (const { weights } of this.bends) {
            for (const laps of weights) {
                const last = by > 0 ? laps[LAPS - 1] + laps[LAPS] : 0;
                if (by > 0) laps.copyWithin(1, 0);
                else laps.copyWithin(0, 1);
                laps[by > 0 ? 0 : LAPS] = 0;
                if (by > 0) laps[LAPS] = last;
            }
        }
        this.weigh();
    }

    private get likeliestLength() {
        return this.lengths[this.share.indexOf(Math.max(...this.share))];
    }

    /** Clearly turned in the middle of the leg that is taken for the last lap: perhaps walked back. */
    private get turnedInLastLeg() {
        const length = this.likeliestLength;
        const end = this.unsettled?.at ?? this.walked;
        return this.bends.some(({ at, turn }) => turn > CLEAR_TURN && end - at > 0.12 * length && end - at < 0.88 * length);
    }

    /** Still walking straight on, without a turn or stop where the hill should have been. */
    private get hasNoEnd() {
        const latest = this.bends[this.bends.length - 1]?.at ?? 0;
        return this.onFoot && !this.unsettled && this.walked - latest > NO_END * this.likeliestLength;
    }

    private announce(): SayLap | null {
        if (!this.chance.length || this.announced >= LAPS) return null;
        const last = this.announced === LAPS - 1;
        if (this.away) {
            // Steps outside prove nothing, but whoever leaves after a likely seventh lap has finished it
            if (!last || this.finishedInside < 0.5) return null;
            this.announced += 1;
            return { uncertain: this.doubtful || this.finishedInside < LAST_SURE };
        }
        const more = sum(this.chance.slice(this.announced + 1));
        this.openSeconds = more > OPEN ? this.openSeconds + 1 : 0;
        if (this.openSeconds > OPEN_SECONDS) this.doubtful = true;
        this.likelySeconds = more > RATHER_LIKELY ? this.likelySeconds + 1 : 0;
        const waited = this.likelySeconds >= (last ? LAST_WAIT_SECONDS : WAIT_SECONDS);
        if (more < (last ? LAST_LIKELY : LIKELY) && !waited) return null;
        this.announced += 1;
        return { uncertain: this.doubtful || (last && (more < LAST_SURE || this.turnedInLastLeg || this.hasNoEnd)) };
    }
}
