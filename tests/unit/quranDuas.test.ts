import {
    DUA_PEOPLE, DUA_TOPICS, DuaGroup, duaGroupTitleKey, duaNeighbors, duasInGroup, duaVerseNumbers, parseDuaAddress, QURAN_DUAS,
} from '../../src/data/quranDuas';
import tr from '../../src/locales/tr.json';
import en from '../../src/locales/en.json';

describe('Duas in the Quran', () => {
    it('lists each dua once, in mushaf order', () => {
        const ids = QURAN_DUAS.map(d => d.id);
        expect(new Set(ids).size).toBe(ids.length);
        const order = QURAN_DUAS.map(d => d.surah * 1000 + d.from);
        expect([...order].sort((a, b) => a - b)).toEqual(order);
    });

    it('has valid verse ranges and at least one topic', () => {
        for (const dua of QURAN_DUAS) {
            expect(dua.surah).toBeGreaterThanOrEqual(1);
            expect(dua.surah).toBeLessThanOrEqual(114);
            expect(dua.from).toBeGreaterThanOrEqual(1);
            expect(duaVerseNumbers(dua).length).toBeGreaterThanOrEqual(1);
            expect(dua.topics.length).toBeGreaterThan(0);
        }
    });

    it.each([['tr', tr], ['en', en]])('has every text in %s', (_, locale: any) => {
        for (const dua of QURAN_DUAS) expect(locale.quranDuas.items[dua.id]).toBeTruthy();
        for (const person of DUA_PEOPLE) expect(locale.quranDuas.people[person]).toBeTruthy();
        for (const topic of DUA_TOPICS) expect(locale.quranDuas.topics[topic]).toBeTruthy();
    });

    it('reaches every dua from its person and its topics', () => {
        const groups: DuaGroup[] = [...DUA_PEOPLE, ...DUA_TOPICS];
        // One address space: a person and a topic can't share an id
        expect(new Set(groups).size).toBe(groups.length);
        for (const group of groups) expect(duasInGroup(group).length).toBeGreaterThan(0);
        for (const dua of QURAN_DUAS) {
            for (const group of [dua.who, ...dua.topics, 'all' as const]) expect(duasInGroup(group)).toContain(dua);
        }
        expect(duaGroupTitleKey('ibrahim')).toBe('quranDuas.people.ibrahim');
        expect(duaGroupTitleKey('family')).toBe('quranDuas.topics.family');
    });

    it('moves through the list the dua was opened from', () => {
        const ids = (id: string, group?: DuaGroup) => {
            const { previous, next } = duaNeighbors(id, group);
            return [previous?.id, next?.id];
        };
        expect(ids('1_5')).toEqual([undefined, '2_126']);
        expect(ids('114_1')).toEqual(['113_1', undefined]);
        expect(ids('2_129', 'ibrahim')).toEqual(['2_128', '2_260']);
        // Not in the group: the whole list
        expect(ids('2_129', 'musa')).toEqual(['2_128', '2_201']);
        expect(ids('9_9')).toEqual([undefined, undefined]);
    });

    it('reads the address of a dua, a group and the index', () => {
        expect(parseDuaAddress('2_126')).toEqual({ duaId: '2_126' });
        expect(parseDuaAddress('ibrahim')).toEqual({ duaGroup: 'ibrahim' });
        expect(parseDuaAddress('all')).toEqual({ duaGroup: 'all' });
        expect(parseDuaAddress('nothing')).toEqual({});
        expect(parseDuaAddress(undefined)).toEqual({});
    });
});
