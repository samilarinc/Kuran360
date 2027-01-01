import type { DuaItem } from '@/types';
import { groupDuas } from '@/utils/duaList';

const dua = (id: string, person = ''): DuaItem => ({ id, person, topic: 't', isChecked: false, isPersonal: !person, createdAt: 1 });
const shape = (duas: DuaItem[]) => groupDuas(duas).map(group => [group.person, group.duas.map(d => d.id).join('')]);

describe('dua groups', () => {
    it('puts the own duas first, then each person once in the order they were added', () => {
        expect(shape([dua('a', 'Annem'), dua('b'), dua('c', 'Emre'), dua('d', 'Annem'), dua('e')]))
            .toEqual([[null, 'be'], ['Annem', 'ad'], ['Emre', 'c']]);
    });

    it('sees one person in different spellings of a name', () => {
        expect(shape([dua('a', 'İsmail'), dua('b', ' ismail '), dua('c', 'ISMAIL')])).toEqual([['İsmail', 'abc']]);
    });

    it('keeps a dua saved without a name, and has no group for nobody', () => {
        const nameless = { ...dua('a'), person: undefined as unknown as string, isPersonal: false };
        expect(shape([nameless])).toEqual([['', 'a']]);
        expect(shape([])).toEqual([]);
    });
});
