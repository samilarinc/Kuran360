import {
    emptyKazaCounts, emptyKazaTally, kazaCountsOf, mergeFastLog, mergeKazaTally, normalizeKazaTally, stableJson,
    tallyFromCounts, withKazaCounts,
} from '@/services/fastingKazaMerge';
import type { ThreeMonthsState } from '@/services/threeMonths';

const log = (state: Partial<ThreeMonthsState>): ThreeMonthsState => ({ fasts: {}, plans: {}, ...state });

describe('mergeFastLog', () => {
    it('keeps days only one side knows', () => {
        const local = log({ fasts: { '2027-02-10': 'fasted' } });
        const remote = log({ fasts: { '2027-02-11': 'missed' } });
        const { state, changes } = mergeFastLog(local, remote);
        expect(state.fasts).toEqual({ '2027-02-10': 'fasted', '2027-02-11': 'missed' });
        expect(changes).toEqual([{ before: undefined, after: 'missed' }]);
    });

    it('takes the later change of a day both know', () => {
        const local = log({ fasts: { d: 'missed' }, edited: { d: 200 } });
        const remote = log({ fasts: { d: 'fasted' }, edited: { d: 100 } });
        expect(mergeFastLog(local, remote).state.fasts).toEqual({ d: 'missed' });
        expect(mergeFastLog(local, remote).changes).toEqual([]);
        const newerRemote = log({ fasts: { d: 'fasted' }, edited: { d: 300 } });
        const merged = mergeFastLog(local, newerRemote);
        expect(merged.state.fasts).toEqual({ d: 'fasted' });
        expect(merged.state.edited).toEqual({ d: 300 });
        expect(merged.changes).toEqual([{ before: 'missed', after: 'fasted' }]);
    });

    it('prefers the account copy without times or on a tie', () => {
        expect(mergeFastLog(log({ fasts: { d: 'fasted' } }), log({ fasts: { d: 'missed' } })).state.fasts).toEqual({ d: 'missed' });
        const tie = mergeFastLog(log({ fasts: { d: 'fasted' }, edited: { d: 5 } }), log({ fasts: { d: 'missed' }, edited: { d: 5 } }));
        expect(tie.state.fasts).toEqual({ d: 'missed' });
    });

    it('a timed edit beats an untimed mark from before the sync', () => {
        const local = log({ fasts: { d: 'fasted' }, edited: { d: 10 } });
        expect(mergeFastLog(local, log({ fasts: { d: 'missed' } })).state.fasts).toEqual({ d: 'fasted' });
    });

    it('does not bring back a mark cleared later on the other side', () => {
        const local = log({ fasts: { d: 'missed' }, edited: { d: 100 } });
        const remote = log({ fasts: {}, edited: { d: 200 } });
        const { state, changes } = mergeFastLog(local, remote);
        expect(state.fasts).toEqual({});
        expect(state.edited).toEqual({ d: 200 });
        expect(changes).toEqual([{ before: 'missed', after: undefined }]);
        // ...but a mark made after the clear stays
        expect(mergeFastLog(log({ fasts: { d: 'fasted' }, edited: { d: 300 } }), remote).state.fasts).toEqual({ d: 'fasted' });
    });

    it('merges plans by year, the later side winning a year both have', () => {
        const local = log({ plans: { 1448: { startedAt: '2027-01-01' }, 1447: { startedAt: 'a' } }, prefsAt: 20 });
        const remote = log({ plans: { 1448: { startedAt: '2027-02-01' }, 1449: { startedAt: 'b' } }, prefsAt: 10 });
        const { state } = mergeFastLog(local, remote);
        expect(state.plans).toEqual({ 1447: { startedAt: 'a' }, 1448: { startedAt: '2027-01-01' }, 1449: { startedAt: 'b' } });
        expect(state.prefsAt).toBe(20);
        expect(mergeFastLog({ ...local, prefsAt: 5 }, remote).state.plans[1448]).toEqual({ startedAt: '2027-02-01' });
    });

    it('takes askFasts from the later side, the account on a tie, else whichever has it', () => {
        expect(mergeFastLog(log({ askFasts: true, prefsAt: 2 }), log({ askFasts: false, prefsAt: 1 })).state.askFasts).toBe(true);
        expect(mergeFastLog(log({ askFasts: true }), log({ askFasts: false })).state.askFasts).toBe(false);
        expect(mergeFastLog(log({ askFasts: true }), log({})).state.askFasts).toBe(true);
        expect(mergeFastLog(log({ prefsAt: 9 }), log({ askFasts: true })).state.askFasts).toBe(true);
    });

    it('unions the answered days', () => {
        const { state } = mergeFastLog(log({ answered: ['2027-02-11', '2027-02-09'] }), log({ answered: ['2027-02-10', '2027-02-11'] }));
        expect(state.answered).toEqual(['2027-02-09', '2027-02-10', '2027-02-11']);
    });

    it('is the same both ways round once times differ, and settles', () => {
        const a = log({ fasts: { x: 'fasted', y: 'missed' }, edited: { x: 1, y: 5 } });
        const b = log({ fasts: { y: 'fasted', z: 'missed' }, edited: { y: 3, z: 4 } });
        const ab = mergeFastLog(a, b).state;
        expect(stableJson(ab)).toBe(stableJson(mergeFastLog(b, a).state));
        expect(mergeFastLog(ab, ab).changes).toEqual([]);
        expect(stableJson(mergeFastLog(ab, ab).state)).toBe(stableJson(ab));
    });
});

describe('kaza tally', () => {
    const counts = (partial: Partial<ReturnType<typeof emptyKazaCounts>>) => ({ ...emptyKazaCounts(), ...partial });

    it('turns counts saved before the tally into owed ones', () => {
        const tally = tallyFromCounts({ sabah: 3, oruc: 2 });
        expect(tally.owed).toEqual(counts({ sabah: 3, oruc: 2 }));
        expect(tally.madeUp).toEqual(emptyKazaCounts());
        expect(kazaCountsOf(tally)).toEqual(counts({ sabah: 3, oruc: 2 }));
    });

    it('adds rises to owed and falls to made up', () => {
        const tally = withKazaCounts(tallyFromCounts({ sabah: 3 }), counts({ sabah: 1, ogle: 4 }));
        expect(tally.owed).toEqual(counts({ sabah: 3, ogle: 4 }));
        expect(tally.madeUp).toEqual(counts({ sabah: 2 }));
        expect(kazaCountsOf(tally)).toEqual(counts({ sabah: 1, ogle: 4 }));
    });

    it('merges by the larger of each counter, so a make-up is not undone by an older copy', () => {
        const before = tallyFromCounts({ sabah: 5 });
        const madeUpElsewhere = withKazaCounts(before, counts({ sabah: 4 }));
        const merged = mergeKazaTally(before, madeUpElsewhere);
        expect(kazaCountsOf(merged)).toEqual(counts({ sabah: 4 }));
        expect(stableJson(mergeKazaTally(madeUpElsewhere, before))).toBe(stableJson(merged));
    });

    it('does not double the same debt entered on two devices before the sync', () => {
        const merged = mergeKazaTally(tallyFromCounts({ sabah: 500 }), tallyFromCounts({ sabah: 500 }));
        expect(kazaCountsOf(merged).sabah).toBe(500);
    });

    it('reads broken numbers as 0', () => {
        expect(normalizeKazaTally({ owed: { sabah: -2, ogle: Number.NaN, ikindi: 2.7 } })).toEqual({
            owed: counts({ ikindi: 2 }), madeUp: emptyKazaCounts(),
        });
        expect(normalizeKazaTally(undefined)).toEqual(emptyKazaTally());
    });
});

describe('fasting log and kaza merged together', () => {
    // What the sync does with one account snapshot: the log's merge moves the device's owed fasts for each mark it
    // changed (syncKazaFast), then the tallies merge
    const missedDelta = (changes: ReturnType<typeof mergeFastLog>['changes']) =>
        changes.reduce((sum, c) => sum + (c.after === 'missed' ? 1 : 0) - (c.before === 'missed' ? 1 : 0), 0);
    const syncOnce = (localLog: ThreeMonthsState, localTally: ReturnType<typeof tallyFromCounts>, remoteLog: ThreeMonthsState, remoteTally: ReturnType<typeof tallyFromCounts>) => {
        const { state, changes } = mergeFastLog(localLog, remoteLog);
        const current = kazaCountsOf(localTally);
        const moved = withKazaCounts(localTally, { ...current, oruc: Math.max(0, current.oruc + missedDelta(changes)) });
        return { log: state, tally: mergeKazaTally(moved, remoteTally) };
    };

    it('counts a missed day another device brought once', () => {
        const remoteLog = log({ fasts: { r1: 'missed' }, edited: { r1: 1 } });
        const remoteTally = tallyFromCounts({ oruc: 1 });
        const result = syncOnce(log({}), emptyKazaTally(), remoteLog, remoteTally);
        expect(kazaCountsOf(result.tally).oruc).toBe(1);
        // The next snapshot (the same copy, or this device's own write coming back) changes nothing
        const again = syncOnce(result.log, result.tally, remoteLog, remoteTally);
        expect(kazaCountsOf(again.tally).oruc).toBe(1);
    });

    it('adds up different missed days kept on two devices before the sync', () => {
        const a = syncOnce(log({ fasts: { r1: 'missed' } }), tallyFromCounts({ oruc: 1 }), log({ fasts: { r2: 'missed' } }), tallyFromCounts({ oruc: 1 }));
        expect(kazaCountsOf(a.tally).oruc).toBe(2);
        // The other device then gets the merged copy and agrees
        const b = syncOnce(log({ fasts: { r2: 'missed' } }), tallyFromCounts({ oruc: 1 }), a.log, a.tally);
        expect(kazaCountsOf(b.tally).oruc).toBe(2);
    });

    it('keeps a missed day made up on another device made up', () => {
        const remoteLog = log({ fasts: { r1: 'missed' }, edited: { r1: 1 } });
        const remoteTally = withKazaCounts(tallyFromCounts({ oruc: 1 }), emptyKazaCounts());
        const result = syncOnce(log({}), emptyKazaTally(), remoteLog, remoteTally);
        expect(kazaCountsOf(result.tally).oruc).toBe(0);
    });

    it('takes a missed day unmarked later on another device off once', () => {
        const local = log({ fasts: { r1: 'missed' }, edited: { r1: 1 } });
        const localTally = tallyFromCounts({ oruc: 1 });
        const remoteTally = withKazaCounts(localTally, emptyKazaCounts());
        const result = syncOnce(local, localTally, log({ fasts: {}, edited: { r1: 2 } }), remoteTally);
        expect(result.log.fasts).toEqual({});
        expect(kazaCountsOf(result.tally).oruc).toBe(0);
    });
});
