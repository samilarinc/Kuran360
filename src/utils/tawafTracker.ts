/**
 * Counts the laps of a tawaf from the phone's location and motion.
 *
 * What is tracked is one number: how far around the Kaaba the walker has come, in degrees counterclockwise from the
 * Black Stone line. A location gives it directly, but far less precisely close to the Kaaba than far out. Between
 * locations the gyroscope fills in: walking once around a circle turns the body once, however the phone is carried.
 * Both are joined by a Kalman filter over the angle and the speed the gyroscope doesn't explain (all of it when there
 * is no usable motion, e.g. in a wheelchair). Its variance also says when a count can't be trusted.
 *
 * Near the Kaaba a wrong location can stay on one side of it for a whole lap. While someone walks, the turn therefore
 * counts for more: the unexplained speed fades, and a fast turn is spread over time instead of being left out.
 */

export interface LatLon {
    latitude: number;
    longitude: number;
}

/** Middle of the Kaaba's four corners (OpenStreetMap). */
export const KAABA_CENTER: LatLon = { latitude: 21.422517, longitude: 39.826183 };
/** Bearing from there to the line on the floor between the Black Stone and the green light (108-110° at any distance). */
export const START_LINE_BEARING = 109;

export const LAPS = 7;

/** Farther out than the mosque's outermost tawaf floors. */
const MAX_RADIUS_M = 300;
const MIN_RADIUS_M = 8;
/** A location whose error is this share of the distance to the Kaaba says nothing about the side one is on. */
const MAX_ERROR_RATIO = 0.9;
/** Without an accepted location for this long, the unexplained speed is no longer assumed to go on: the walker may have stopped. */
const MAX_EXTRAPOLATION_MS = 10_000;
/** A longer gap makes the count worth checking; with steps and turns to go by it may be longer. */
const MAX_GAP_MS = 20_000;
const MAX_GAP_WALKING_MS = 45_000;
/** Good locations outside the mosque for this long mean the walker has left. */
const LEFT_AFTER_MS = 60_000;
const MAX_OUTSIDE_ACCURACY_M = 100;
/** Location errors last for many seconds, so each single location counts for less than its accuracy says. */
const REPEATED_ERROR_FACTOR = 4;
const MIN_ACCURACY_M = 4;
/** Between the Kaaba and the towers the real error is often larger than the reported one. */
const REALISTIC_ACCURACY_M = 8;
/**
 * Faster turns are mostly the phone being moved or the walker looking around, which is soon turned back, but also real
 * turns after a stop. They are added little by little, so that one turned back in time hardly shows.
 */
const MAX_TURN_PER_SECOND = 25;
const FAST_TURN_SECONDS = 40;
/** A fast turn beyond this is someone turning right round on the spot, or the phone: a whole circle of it means nothing. */
const MAX_FAST_TURN_DEG = 270;
/** How much of a turn is taken to be wrong, and the error (degrees) added every second. */
const TURN_ERROR = 0.2;
const TURN_ERROR_PER_SECOND = 1;
/** Someone taking this many steps per second is walking; single steps are also reported in a wheelchair. */
const WALKING_STEPS_PER_SECOND = 0.2;
const STEP_RATE_SECONDS = 20;
const MAX_MOTION_AGE_MS = 5000;
/** The unexplained speed (degrees per second): what it may be at first, and how much it changes per second. */
const INITIAL_SPEED_VARIANCE = 2 ** 2;
const SPEED_VARIANCE_PER_SECOND = 0.15 ** 2;
/** The same while walking, when the gyroscope explains the way around; the rest fades within this time. */
const WALKING_SPEED_VARIANCE_PER_SECOND = 0.02 ** 2;
const SPEED_FADE_SECONDS = 60;
/** Nobody walks a tawaf backwards for long; a little is left for the gyroscope reporting too much. */
const MIN_SPEED = -1;
/**
 * Someone this little past the line when starting is taken to be standing on it; farther on, their first lap begins at
 * the next crossing. Grows with the location's error: near the Kaaba it alone puts someone before the line this far past it.
 */
const MIN_ON_LINE_DEG = 10;
const MAX_ON_LINE_DEG = 60;
const ON_LINE_ERROR_FACTOR = 1.5;
/** Started this little past the line, a wrong location may have decided whether the first lap counts. */
const NEAR_LINE_DEG = 30;
/** That also goes for a start this many location errors beyond what is taken to be on the line. */
const START_DOUBT_ERRORS = 2;
/** This far around (counted from the line), whether the first lap counts is settled. */
const START_SETTLED_DEG = 330;
/** Someone who went back this much further began there. */
const WALKED_BACK_DEG = 20;
/** The turn of the phone may drift this much from the way around: more than putting it away, less than a lap. */
const MAX_TURN_DIFFERENCE_DEG = 200;
/** Shorter differences are the phone in use; slower ones the gyroscope's own drift and the phone put back differently. */
const TURN_DIFFERENCE_SECONDS = 30;
const TURN_DRIFT_SECONDS = 1200;
/** The turn is only compared when the gyroscope reported for this share of the time. */
const MIN_TURN_COVERAGE = 0.9;
const MIN_PAST_LINE_DEG = 20;
const MAX_PAST_LINE_DEG = 25;
/** When the latest locations are behind the angle, a lap is reported up to this much later. */
const MAX_WAIT_DEG = 45;
const AHEAD_SECONDS = 15;
/** Latest locations this far from the angle on average may be a lap being lost or gained. */
const MAX_AHEAD_DEG = 90;
/** Above these a finished lap is reported as uncertain. */
const UNCERTAIN_SIGMA_DEG = 50;
const UNCERTAIN_LAP_SIGMA_DEG = 70;
const MIN_LAP_MS = 45_000;
/** Someone saying they are at the line may be this far off it. */
const AT_LINE_ERROR_DEG = 10;
/** A lap added by hand this far around is the one about to be detected. */
const ABSORB_FRACTION = 0.75;

export type TawafStatus =
    /** No usable location yet. */
    | 'locating'
    /** The location isn't in the mosque. */
    | 'far'
    /** On the way to the Black Stone line, or to Safa. */
    | 'beforeStart'
    | 'walking'
    /** Counting, but the place around the Kaaba is a guess for now. */
    | 'weak';

export interface TawafLap {
    /** The signal was too poor to be sure of this lap. */
    uncertain: boolean;
}

export interface TawafTrackerOptions {
    center?: LatLon;
    /** null: the line is where the walk begins (for trying it out around any spot). */
    lineBearing?: number | null;
    /** Some laps are already counted, so a start past the line may leave out the lap being walked. */
    continuing?: boolean;
}

const toDegrees = (radians: number) => (radians * 180) / Math.PI;
/** Share by which something fading or averaged over `duration` seconds changes in `seconds`. */
const shareOf = (seconds: number, duration: number) => 1 - Math.exp(-seconds / duration);
const wrap180 = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;

/** Distance in meters and bearing in degrees from `center`. */
export const polarFrom = (center: LatLon, point: LatLon) => {
    const north = (point.latitude - center.latitude) * 110_574;
    const east = (point.longitude - center.longitude) * 111_320 * Math.cos((center.latitude * Math.PI) / 180);
    return { distance: Math.hypot(north, east), bearing: (toDegrees(Math.atan2(east, north)) + 360) % 360 };
};

export class TawafTracker {
    private center: LatLon;
    private lineBearing: number | null;
    private lineIsStart: boolean;
    /** Degrees walked past the line; negative until it is first reached. */
    private angle = 0;
    private continuing: boolean;
    /** The line was reached after counting was started. */
    private begun = false;
    /** The user said they were at the line before there was a location. */
    private atLinePending = false;
    /** Degrees past the line where the walk began. Later locations correct it too, and it decides whether the first lap counts. */
    private startAngle = 0;
    /** 360 while the first lap begins at the next crossing: `angle` is this much less than counted from the line at the start. */
    private skipped = 0;
    private startSettled = false;
    // Covariance of the start with angle and speed
    private startCovariance = 0;
    private startSpeedCovariance = 0;
    private lastAccepted = 0;
    private lastLocation = 0;
    private lastMotion = 0;
    private stepRate = 0;
    /** Fast turns not yet added to the angle. */
    private fastTurn = 0;
    /** How far the latest locations are ahead of the angle on average. */
    private ahead = 0;
    private outsideSince: number | null = null;
    private farTime: number | null = null;
    // The phone's whole turn and the angle since a common start
    private turned = 0;
    private turnedSeconds = 0;
    private turnedFrom = 0;
    private angleFrom = 0;
    /** Their difference without short swings, and the part of it that came slowly. */
    private turnDifference = 0;
    private turnDrift = 0;
    /** Something since the start makes the count worth checking. Never taken back. */
    private doubt = false;
    /** Degrees per second beyond what the gyroscope reported. */
    private speed = 0;
    // Covariance of angle and speed
    private variance = 0;
    private covariance = 0;
    private speedVariance = INITIAL_SPEED_VARIANCE;
    /** Error of the latest location in degrees, which no number of locations averages away. */
    private locationError = 0;
    private located = false;
    private far = false;
    private laps = 0;
    private lapMaxSigma = 0;
    private lapStartedAt: number | null = null;
    /** Laps added by hand that are still about to be detected. */
    private early = 0;
    private lastTime: number | null = null;

    constructor({ center = KAABA_CENTER, lineBearing = START_LINE_BEARING, continuing = false }: TawafTrackerOptions = {}) {
        this.center = center;
        this.lineBearing = lineBearing;
        this.lineIsStart = lineBearing === null;
        this.continuing = continuing;
    }

    private get sigma() {
        return Math.sqrt(this.variance + this.locationError ** 2);
    }

    get canBegin() {
        return this.laps === 0;
    }

    get status(): TawafStatus {
        if (this.far) return 'far';
        if (!this.located) return 'locating';
        if (this.sigma > UNCERTAIN_SIGMA_DEG) return 'weak';
        return this.begun ? 'walking' : 'beforeStart';
    }

    /** The count may be wrong: laps were missed or guessed since the start. */
    get doubtful() {
        return this.doubt;
    }

    /** Since when (in the time of the events) the walker has been outside the mosque; null when inside or unknown. */
    get farSince(): number | null {
        return this.far ? this.farTime : null;
    }

    /** Share of the current lap walked, 0–1; null when unknown or before the line. */
    get lapFraction(): number | null {
        if (!this.located || !this.begun) return null;
        return Math.max(0, Math.min(1, (this.angle - this.laps * 360) / 360));
    }

    /** Where the walker is, in degrees counterclockwise from the line; null while unknown. */
    get position(): number | null {
        return this.located && !this.far ? ((this.angle % 360) + 360) % 360 : null;
    }

    /** The user counted a lap by hand: if one is just about to be detected, it is that one. */
    addedByHand() {
        if ((this.lapFraction ?? 0) >= ABSORB_FRACTION) this.early += 1;
    }

    /** The user took a lap back: one added early is no longer waited for. */
    removedByHand() {
        this.early = Math.max(0, this.early - 1);
    }

    /**
     * The user is at the line and their lap begins now, which settles what a location can't: whether an earlier crossing
     * was the way in or the first lap. Only before a lap is counted.
     */
    beginAtStart() {
        if (!this.canBegin || this.far) return;
        if (!this.located) {
            this.atLinePending = true;
            return;
        }
        if (this.lineIsStart && this.lineBearing !== null) this.lineBearing -= this.angle;
        this.angle = 0;
        this.beginLap();
    }

    private beginLap() {
        const time = this.lastTime ?? 0;
        this.atLinePending = false;
        this.begun = true;
        this.doubt = false;
        this.skipped = 0;
        this.startSettled = true;
        this.early = 0;
        this.ahead = 0;
        this.speed = 0;
        this.variance = AT_LINE_ERROR_DEG ** 2;
        this.covariance = 0;
        this.speedVariance = INITIAL_SPEED_VARIANCE;
        this.lapMaxSigma = 0;
        this.lapStartedAt = null;
        this.compareTurnFromHere(time);
        // The time that counts from here on is that of the next event: unusable locations may have come for a while
        this.lastTime = null;
    }

    private isWalking(time: number) {
        return this.stepRate > WALKING_STEPS_PER_SECOND && time - this.lastMotion < MAX_MOTION_AGE_MS;
    }

    private passTime(time: number) {
        const seconds = this.lastTime === null ? 0 : Math.max(0, (time - this.lastTime) / 1000);
        if (this.lastTime === null) this.lastAccepted = time;
        const trusted = Math.max(0, Math.min(seconds, (this.lastAccepted + MAX_EXTRAPOLATION_MS - (this.lastTime ?? time)) / 1000));
        this.lastTime = Math.max(time, this.lastTime ?? time);
        this.angle += this.speed * trusted;
        const walking = this.isWalking(time);
        // Before the first lap only silence from both counts: it may have begun meanwhile
        const lastHeard = this.begun ? this.lastAccepted : Math.max(this.lastAccepted, this.lastMotion);
        if (this.located && time - lastHeard > (walking || !this.begun ? MAX_GAP_WALKING_MS : MAX_GAP_MS)) this.doubt = true;
        this.startCovariance += seconds * this.startSpeedCovariance;
        this.variance += 2 * seconds * this.covariance + seconds ** 2 * this.speedVariance;
        this.covariance += seconds * this.speedVariance;
        this.speedVariance += (walking ? WALKING_SPEED_VARIANCE_PER_SECOND : SPEED_VARIANCE_PER_SECOND) * seconds;
        if (!walking) return;
        const kept = 1 - shareOf(seconds, SPEED_FADE_SECONDS);
        this.speed *= kept;
        this.covariance *= kept;
        this.startSpeedCovariance *= kept;
        this.speedVariance *= kept ** 2;
    }

    /** `turn`: degrees the phone turned counterclockwise around the vertical over the last `seconds`, `steps` taken meanwhile. */
    addMotion(time: number, turn: number, steps: number, seconds: number): TawafLap | null {
        if (!this.located || this.far || ![time, turn, steps, seconds].every(Number.isFinite)) return null;
        this.passTime(time);
        this.lastMotion = time;
        this.turned += turn;
        this.turnedSeconds += seconds;
        if (seconds > 0) this.stepRate += (steps / seconds - this.stepRate) * shareOf(seconds, STEP_RATE_SECONDS);
        const difference = this.turned - this.fastTurn - (this.angle - this.angleFrom);
        this.turnDifference += (difference - this.turnDifference) * shareOf(seconds, TURN_DIFFERENCE_SECONDS);
        this.turnDrift += (this.turnDifference - this.turnDrift) * shareOf(seconds, TURN_DRIFT_SECONDS);
        if (steps > 0 && seconds > 0 && Math.abs(turn) / seconds <= MAX_TURN_PER_SECOND) {
            this.angle += turn;
            this.variance += (TURN_ERROR * turn) ** 2 + TURN_ERROR_PER_SECOND ** 2 * seconds;
        } else {
            this.fastTurn += turn;
            const about = Math.abs(this.fastTurn) > MAX_FAST_TURN_DEG ? Math.sign(this.fastTurn) * 360 : 0;
            this.fastTurn -= about;
            this.turned -= about;
        }
        // Forgotten instead while not walking: someone standing turns about, and a wheelchair goes by the locations
        const due = this.fastTurn * shareOf(seconds, FAST_TURN_SECONDS);
        this.fastTurn -= due;
        if (this.isWalking(time)) this.angle += due;
        return this.checkLap(time);
    }

    addLocation(time: number, point: LatLon, accuracy: number): TawafLap | null {
        if (![time, point.latitude, point.longitude, accuracy].every(Number.isFinite)) return null;
        const { distance, bearing } = polarFrom(this.center, point);
        const error = Math.max(accuracy, MIN_ACCURACY_M);
        if (distance - error > MAX_RADIUS_M) {
            this.passOutside(time, accuracy);
            return null;
        }
        if (distance < MIN_RADIUS_M || error / distance > MAX_ERROR_RATIO) return null;
        this.outsideSince = null;
        this.lineBearing ??= bearing;
        const measured = wrap180(this.lineBearing - bearing);
        if (this.far) this.comeBack(time, measured);
        this.locationError = toDegrees(Math.atan(Math.max(accuracy, REALISTIC_ACCURACY_M) / distance));
        const measuredVariance = (REPEATED_ERROR_FACTOR * this.locationError) ** 2;

        if (!this.located) {
            this.located = true;
            this.lastTime = time;
            this.lastAccepted = time;
            this.lastLocation = time;
            this.angle = measured;
            this.skipped = 0;
            this.startSettled = false;
            this.variance = this.locationError ** 2;
            if (this.atLinePending) {
                // They may have walked on since saying so
                if (this.angle < -90) this.angle += 360;
                this.beginLap();
                return null;
            }
            this.startHere();
            this.judgeStart();
            this.doubt ||= this.startMayBeWrong;
            this.compareTurnFromHere(time);
            return null;
        }
        this.passTime(time);
        const difference = wrap180(measured - this.angle);
        const total = this.variance + measuredVariance;
        this.ahead += (difference - this.ahead) * shareOf((time - this.lastLocation) / 1000, AHEAD_SECONDS);
        this.lastLocation = time;
        if (this.begun && Math.abs(this.ahead) > MAX_AHEAD_DEG) this.doubt = true;
        if (difference ** 2 > 9 * total) {
            // A stray location; if they keep coming, the growing variance lets them through
            this.variance += (difference / 6) ** 2;
        } else {
            this.lastAccepted = time;
            const angleGain = this.variance / total;
            const speedGain = this.covariance / total;
            this.angle += angleGain * difference;
            this.speed = Math.max(MIN_SPEED, this.speed + speedGain * difference);
            this.startAngle += (this.startCovariance / total) * difference;
            this.startSpeedCovariance -= speedGain * this.startCovariance;
            this.startCovariance *= 1 - angleGain;
            this.speedVariance -= speedGain * this.covariance;
            this.covariance *= 1 - angleGain;
            this.variance *= 1 - angleGain;
        }
        return this.checkLap(time);
    }

    private startHere() {
        this.startAngle = this.angle + this.skipped;
        this.startCovariance = this.variance;
        this.startSpeedCovariance = this.covariance;
    }

    private get onLineDeg() {
        return Math.max(MIN_ON_LINE_DEG, Math.min(MAX_ON_LINE_DEG, ON_LINE_ERROR_FACTOR * this.locationError));
    }

    /** The start is so near the line that the first lap may be one too many or left out, or a lap being walked is left out. */
    private get startMayBeWrong() {
        return this.startAngle > 0 && this.startAngle < Math.max(NEAR_LINE_DEG, this.onLineDeg + START_DOUBT_ERRORS * this.locationError)
            || (this.continuing && this.angle < -180);
    }

    /**
     * Someone past the line may not have begun yet, and the way around to it must not count as a lap. One location is
     * too little to tell, so this stays open until the first lap is nearly done.
     */
    private judgeStart() {
        if (this.startSettled) return;
        // Coming the whole way against the flow, the line is reached at -360
        if (this.angle + this.skipped < -180 - WALKED_BACK_DEG) {
            this.angle += 360;
            this.angleFrom += 360;
            this.startHere();
        }
        const walked = this.angle + this.skipped;
        // Came to the line against the flow
        if (walked < this.startAngle - WALKED_BACK_DEG) this.startHere();
        const skipped = this.startAngle > this.onLineDeg ? 360 : 0;
        this.angle += this.skipped - skipped;
        this.angleFrom += this.skipped - skipped;
        this.skipped = skipped;
        this.begun = this.angle >= 0;
        if (walked < START_SETTLED_DEG) return;
        this.startSettled = true;
        this.doubt ||= this.startMayBeWrong;
    }

    private passOutside(time: number, accuracy: number) {
        if (this.located && accuracy > MAX_OUTSIDE_ACCURACY_M) return;
        this.outsideSince ??= time;
        if (this.far || (this.located && time - this.outsideSince < LEFT_AFTER_MS)) return;
        this.far = true;
        this.farTime = this.outsideSince;
        if (this.begun) this.doubt = true;
    }

    /** The way walked to come back is no part of the lap, so the place in it may only stay or go back. */
    private comeBack(time: number, measured: number) {
        this.far = false;
        if (!this.begun) {
            this.located = false;
            return;
        }
        const difference = wrap180(measured - this.angle);
        this.angle += difference > MAX_PAST_LINE_DEG ? difference - 360 : difference;
        this.lastTime = time;
        this.lastAccepted = time;
        this.speed = 0;
        this.variance = 0;
        this.covariance = 0;
        this.speedVariance = INITIAL_SPEED_VARIANCE;
        this.compareTurnFromHere(time);
    }

    private compareTurnFromHere(time: number) {
        this.turned = 0;
        this.turnedSeconds = 0;
        this.turnedFrom = time;
        this.turnDifference = 0;
        this.turnDrift = 0;
        this.fastTurn = 0;
        this.angleFrom = this.angle;
    }

    /** A lap lost or gained by wrong locations shows in the phone's whole turn, which no longer fits the way around. */
    private checkTurn(time: number) {
        if (this.turnedSeconds < MIN_TURN_COVERAGE * ((time - this.turnedFrom) / 1000)) return;
        if (Math.abs(this.turnDifference - this.turnDrift) > MAX_TURN_DIFFERENCE_DEG) this.doubt = true;
    }

    private checkLap(time: number): TawafLap | null {
        const { sigma } = this;
        this.judgeStart();
        if (this.angle >= 0) this.begun = true;
        this.checkTurn(time);
        if (!this.begun) return null;
        this.lapStartedAt ??= time;
        this.lapMaxSigma = Math.max(this.lapMaxSigma, sigma);
        const pastLine = Math.max(MIN_PAST_LINE_DEG, Math.min(MAX_PAST_LINE_DEG, sigma));
        const wait = Math.max(0, Math.min(MAX_WAIT_DEG, -this.ahead));
        if (this.angle < (this.laps + 1) * 360 + pastLine + wait) return null;
        const uncertain = sigma > UNCERTAIN_SIGMA_DEG
            || this.lapMaxSigma > UNCERTAIN_LAP_SIGMA_DEG
            || (this.lapStartedAt !== null && time - this.lapStartedAt < MIN_LAP_MS);
        this.laps += 1;
        this.lapMaxSigma = sigma;
        this.lapStartedAt = time;
        if (this.early > 0) {
            this.early = 0;
            if (uncertain) this.doubt = true;
            return null;
        }
        if (uncertain) this.doubt = true;
        return { uncertain: this.doubt };
    }
}
