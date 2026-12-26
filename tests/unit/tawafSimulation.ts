import { KAABA_CENTER, START_LINE_BEARING, TawafLap, TawafTracker, TawafTrackerOptions } from '@/utils/tawafTracker';

/** Small seeded generator, so a failing walk can be repeated. */
export const randomFrom = (seed: number) => {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};

export interface Walk {
    radius: number;
    /** Reported location error in meters; the real one wanders slowly by about this much, unless `error` is given. */
    accuracy: number;
    /** Real error in meters (per axis). */
    error?: number;
    /** Seconds the real error takes to change. */
    errorSeconds?: number;
    laps?: number;
    /** Degrees past the line where counting is started (negative: before it). */
    from?: number;
    speed?: number;
    gyro?: boolean;
    steps?: boolean;
    /** No locations between these laps, e.g. [2.1, 2.6]. */
    gap?: [number, number];
    /** Stops at these laps for so many seconds, e.g. for the prayer. */
    pauses?: [number, number][];
    /** Whether locations go on during a pause, and whether the walker shuffles about, turning and taking steps. */
    pauseLocations?: boolean;
    pauseFidgeting?: boolean;
    /** Chance per second that the phone is taken out and turned by up to 180°. */
    fiddling?: number;
    /** Chance per second that the walker, or the phone, turns right round within 4 seconds. */
    circling?: number;
    seed: number;
    options?: TawafTrackerOptions;
}

/** Where the walker is `angle` degrees past the line, off by `east` and `north` meters. */
export const placeAt = (radius: number, angle: number, east = 0, north = 0) => {
    const bearing = ((START_LINE_BEARING - angle) * Math.PI) / 180;
    return {
        latitude: KAABA_CENTER.latitude + (radius * Math.cos(bearing) + north) / 110_574,
        longitude: KAABA_CENTER.longitude + (radius * Math.sin(bearing) + east) / (111_320 * Math.cos((KAABA_CENTER.latitude * Math.PI) / 180)),
    };
};

/** Walks around the Kaaba one second at a time; returns where (in true laps) each lap was reported. */
export const simulate = ({ radius, accuracy, laps = 7, from = -10, speed = 1, gyro = true, steps = true, gap, error = accuracy * 0.7, errorSeconds = 33, pauses = [], pauseLocations = true, pauseFidgeting = false, fiddling = 0, circling = 0, seed, options }: Walk) => {
    const random = randomFrom(seed);
    const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
    const tracker = new TawafTracker(options);
    const reported: (TawafLap & { at: number; paused: boolean })[] = [];
    let angle = from;
    let [biasEast, biasNorth] = [normal() * error, normal() * error];
    const keep = Math.exp(-1 / errorSeconds);
    const change = error * Math.sqrt(1 - keep ** 2);
    let pace = speed;
    let pausesDone = 0;
    let pauseLeft = 0;
    let wobble = 0;
    let circleLeft = 0;
    let circleTurn = 0;
    let time = 0;
    // Past the line, on to the Station of Ibrahim
    for (; angle < laps * 360 + 90; time += 1000) {
        const pause = pauses[pausesDone];
        const paused = !!pause && angle >= pause[0] * 360;
        if (paused) {
            pauseLeft = (pauseLeft || pause[1]) - 1;
            if (pauseLeft === 0) pausesDone++;
        }
        // The crowd slows down and speeds up
        pace = Math.max(0, pace + (speed - pace) * 0.1 + normal() * 0.12);
        const moved = paused ? 0 : ((pace / radius) * 180) / Math.PI;
        angle += moved;
        biasEast = biasEast * keep + normal() * change;
        biasNorth = biasNorth * keep + normal() * change;
        const lap = angle / 360;
        const handle = (result: TawafLap | null) => { if (result) reported.push({ ...result, at: lap, paused }); };
        if (gyro) {
            const nextWobble = wobble * 0.8 + normal() * 6;
            let turned = fiddling > random() ? (random() - 0.5) * 360 : 0;
            if (circling && !circleLeft && circling > random()) {
                circleLeft = 4;
                circleTurn = random() < 0.5 ? 90 : -90;
            }
            if (circleLeft) {
                circleLeft--;
                turned += circleTurn;
            }
            const fidgeting = paused && pauseFidgeting;
            const stepsTaken = paused ? Number(fidgeting && random() < 0.5) : steps && pace > 0.2 ? 2 : 0;
            handle(tracker.addMotion(time, moved + nextWobble - wobble + turned + (fidgeting ? normal() * 10 : 0), stepsTaken, 1));
            wobble = nextWobble;
        }
        if ((!gap || lap < gap[0] || lap > gap[1]) && (!paused || pauseLocations)) {
            handle(tracker.addLocation(time, placeAt(radius, angle, biasEast + normal(), biasNorth + normal()), accuracy));
        }
    }
    return { tracker, reported, time };
};
