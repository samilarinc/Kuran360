import tr from '../../src/locales/tr.json';
import en from '../../src/locales/en.json';
import { UMRAH_DUAS, tawafLapDuas } from '../../src/data/umrahDuas';
import { LAPS } from '../../src/utils/tawafTracker';

const ids = UMRAH_DUAS.flatMap(stage => stage.duas.map(dua => dua.id));

describe('umrah duas', () => {
    it.each([['tr', tr], ['en', en]] as const)('%s names every stage and dua, and nothing else', (_, { umrahDuasScreen }) => {
        expect(Object.keys(umrahDuasScreen.stages)).toEqual(UMRAH_DUAS.map(stage => stage.id));
        expect(Object.keys(umrahDuasScreen.duas).sort()).toEqual([...ids].sort());
        for (const dua of Object.values(umrahDuasScreen.duas)) {
            expect(dua.title).not.toBe('');
            expect(dua.meaning).not.toBe('');
        }
    });

    it('has no dua twice', () => {
        expect(new Set(ids).size).toBe(ids.length);
    });

    it('shows every tawaf dua on one of the laps', () => {
        const laps = Array.from({ length: LAPS }, (_, i) => tawafLapDuas(i + 1));
        const tawaf = UMRAH_DUAS.find(stage => stage.id === 'tawaf')!;
        expect(new Set(laps.flat())).toEqual(new Set(tawaf.duas));
        expect(laps.map(duas => duas[0].id)).toEqual(['tawaf-6', ...Array(LAPS - 1).fill('tawaf-2')]);
    });
});
