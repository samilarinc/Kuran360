import { DUAS, duaStretches } from '@/data/duas';
import en from '../../src/locales/en.json';
import tr from '../../src/locales/tr.json';

jest.mock('react-native', () => ({ Platform: { OS: 'web' } }));

const text = (locale: typeof tr | typeof en, id: string) =>
    (locale.duas.items as Record<string, { parts: string[]; sections?: Record<string, string> }>)[id];

describe.each(DUAS.map(dua => [dua.id, dua] as const))('%s', (id, dua) => {
    it('has a meaning for each part and a name for each section in both languages', () => {
        for (const locale of [tr, en]) {
            expect(text(locale as typeof tr, id).parts).toHaveLength(dua.parts.length);
            expect(Object.keys(text(locale as typeof tr, id).sections ?? {})).toEqual((dua.sections ?? []).map(s => s.id));
        }
    });

    it('cuts the recording into sections without gaps', () => {
        const stretches = duaStretches(dua, 264);
        expect(stretches[0].from).toBe(0);
        expect(stretches[stretches.length - 1].to).toBe(264);
        stretches.forEach(({ from, to }, index) => {
            expect(to).toBeGreaterThan(from);
            if (index > 0) expect(from).toBe(stretches[index - 1].to);
        });
    });
});

it('is one stretch without sections', () => {
    expect(duaStretches({ id: 'x', parts: [{ arabic: '' }] }, 60)).toEqual([{ from: 0, to: 60 }]);
});
