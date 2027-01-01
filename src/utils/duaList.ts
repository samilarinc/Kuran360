import type { DuaItem } from '@/types';
import { foldForSearch } from './searchFold';

/** The same limits as the dua request rules in Firestore */
export const DUA_NAME_MAX = 100;
export const DUA_TOPIC_MAX = 1000;

export interface DuaGroup {
    /** null for the user's own duas */
    person: string | null;
    duas: DuaItem[];
}

/** The user's own duas first, then one group per person in the order they were added; "annem" and "Annem" are one person */
export const groupDuas = (duas: DuaItem[]): DuaGroup[] => {
    const own: DuaGroup = { person: null, duas: [] };
    const others = new Map<string, DuaGroup>();
    for (const dua of duas) {
        if (dua.isPersonal) {
            own.duas.push(dua);
            continue;
        }
        const person = (dua.person ?? '').trim();
        const key = foldForSearch(person);
        const group = others.get(key);
        if (group) group.duas.push(dua);
        else others.set(key, { person, duas: [dua] });
    }
    return [own, ...others.values()].filter(group => group.duas.length > 0);
};
