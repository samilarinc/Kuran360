import type { TFunction } from 'i18next';
import { RepeatPlan, RepeatSession, isInfiniteCycles } from '@/utils/repeatSequence';

/** "2:255" or "2:255–257" */
export const formatRepeatRange = (surah: number, plan: Pick<RepeatPlan, 'start' | 'end'>) =>
    plan.start === plan.end ? `${surah}:${plan.start}` : `${surah}:${plan.start}–${plan.end}`;

/** The sheet's one-line summary: "2:255–257 · her ayet 3 kez · 2 tur · 2 sn ara" */
export const formatRepeatSummary = (t: TFunction, surah: number, plan: RepeatPlan) => [
    formatRepeatRange(surah, plan),
    t('repeat.summaryPerVerse', { count: plan.perVerse }),
    isInfiniteCycles(plan.rangeCycles) ? t('repeat.summaryContinuous') : t('repeat.summaryCycles', { count: plan.rangeCycles }),
    plan.gapMs > 0 && t('repeat.summaryGap', { count: plan.gapMs / 1000 }),
].filter(Boolean).join(' · ');

/** The audio bar's status: "Tekrar · 2:256 · 2/3 · tur 1/2"; counters that can't change are left out */
export const formatRepeatStatus = (t: TFunction, session: RepeatSession) => {
    const { plan, position } = session;
    return [
        t('repeat.status'),
        `${session.surah}:${position.verse}`,
        plan.perVerse > 1 && `${position.repeat}/${plan.perVerse}`,
        isInfiniteCycles(plan.rangeCycles)
            ? t('repeat.statusCycleInfinite', { current: position.cycle })
            : plan.rangeCycles > 1 && t('repeat.statusCycle', { current: position.cycle, total: plan.rangeCycles }),
        session.waiting && t('repeat.statusWaiting'),
    ].filter(Boolean).join(' · ');
};
