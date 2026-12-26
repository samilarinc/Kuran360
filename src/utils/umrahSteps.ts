import type { UmrahProgress } from '@/services/umrahProgress';
import { LAPS } from '@/utils/tawafTracker';

/**
 * An umrah from entering ihram to leaving it, as changes to the stored progress.
 * What has to be done before leaving follows "Hac ve Umre ile İlgili Fetvalar" (Din İşleri Yüksek Kurulu, 2025):
 * tawaf 54, 55, 100, 128; sa'y 53, 105, 128; haircut 36, 57, 58. The tawaf prayer has no penalty when left out in the
 * guide's two schools (80), so it is a step but never holds anyone back.
 */
export const UMRAH_PROGRESS_STEPS = ['talbiyah', 'tawaf', 'prayer', 'say', 'haircut'] as const;
export type UmrahProgressStep = typeof UMRAH_PROGRESS_STEPS[number];

export type LapCounter = 'tawaf' | 'say';
export const LAP_KEYS = { tawaf: 'tawafCount', say: 'sayCount' } as const;

export const isStepDone = (progress: UmrahProgress, step: UmrahProgressStep): boolean => {
    switch (step) {
        case 'talbiyah': return !!progress.talbiyahDone;
        case 'tawaf': return progress.tawafCount >= LAPS;
        case 'prayer': return !!progress.prayerDone;
        case 'say': return progress.sayCount >= LAPS;
        case 'haircut': return false;
    }
};

/** The step to do now. A step ticked by hand is passed over once a later one has begun, ticked or not. */
export const currentStep = (progress: UmrahProgress): UmrahProgressStep => {
    const { tawafCount, sayCount } = progress;
    if (!progress.talbiyahDone && tawafCount === 0 && sayCount === 0) return 'talbiyah';
    if (tawafCount < LAPS) return 'tawaf';
    if (!progress.prayerDone && sayCount === 0) return 'prayer';
    return sayCount < LAPS ? 'say' : 'haircut';
};

export const missingLaps = (progress: UmrahProgress): LapCounter[] =>
    (['tawaf', 'say'] as const).filter(counter => progress[LAP_KEYS[counter]] < LAPS);

/** Laps are on the counters that starting an umrah would lose; two full counters are an umrah already done. */
export const hasUnfinishedCount = (progress: UmrahProgress): boolean =>
    progress.tawafCount + progress.sayCount > 0 && missingLaps(progress).length > 0;

const CLEARED = {
    tawafCount: 0,
    sayCount: 0,
    tawafUncertain: false,
    sayUncertain: false,
    talbiyahDone: false,
    prayerDone: false,
    ihramStartedAt: undefined,
};

/** `keepCounts` is for someone who entered ihram earlier and only now says so. */
export const beginUmrah = (progress: UmrahProgress, now: number, keepCounts = false): UmrahProgress => {
    if (progress.isIhram) return progress;
    return {
        ...progress,
        ...(keepCounts ? { talbiyahDone: false } : CLEARED),
        isIhram: true,
        ihramStartedAt: now,
    };
};

export const discardUmrah = (progress: UmrahProgress): UmrahProgress => ({ ...progress, ...CLEARED, isIhram: false });

export const finishUmrah = (progress: UmrahProgress, now: number): UmrahProgress => {
    if (!progress.isIhram || missingLaps(progress).length > 0) return progress;
    return {
        ...discardUmrah(progress),
        history: [{ startedAt: progress.ihramStartedAt, finishedAt: now }, ...(progress.history ?? [])],
    };
};

export const removeUmrah = (progress: UmrahProgress, finishedAt: number): UmrahProgress => ({
    ...progress,
    history: progress.history?.filter(umrah => umrah.finishedAt !== finishedAt),
});
