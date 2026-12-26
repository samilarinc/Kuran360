import tr from '../../src/locales/tr.json';
import en from '../../src/locales/en.json';
import { UMRAH_DUAS } from '../../src/data/umrahDuas';
import { UMRAH_PLACES, UMRAH_SCHOOLS, UMRAH_STEPS, UMRAH_TOPICS, UmrahGuidePoint, pointText } from '../../src/data/umrahGuide';

type Section = { title: string; ruling?: Record<string, string>; points: UmrahGuidePoint[] };
const sections = (locale: typeof tr | typeof en) => ({
    ...(locale.umrahGuideScreen.steps as Record<string, Section>),
    ...(locale.umrahGuideScreen.topics as Record<string, Section>),
});

describe('umrah guide', () => {
    it.each([['tr', tr], ['en', en]] as const)('%s has every step and topic, with a text for both schools', (_, locale) => {
        const all = sections(locale);
        expect(Object.keys(all)).toEqual([...UMRAH_STEPS, ...UMRAH_TOPICS].map(s => s.id));
        for (const { points } of Object.values(all)) {
            expect(points.length).toBeGreaterThan(0);
            for (const point of points) for (const school of UMRAH_SCHOOLS) expect(pointText(point, school)).not.toBe('');
        }
        for (const step of UMRAH_STEPS) expect(Boolean(all[step.id].ruling)).toBe(Boolean(step.ruled));
    });

    it('says the same things in both languages', () => {
        const shape = (locale: typeof tr | typeof en) =>
            Object.entries(sections(locale)).map(([id, s]) => [id, s.points.map(p => Object.keys(p))]);
        expect(shape(en)).toEqual(shape(tr));
    });

    it('shows only duas that exist', () => {
        const ids = UMRAH_DUAS.flatMap(c => c.duas.map(d => d.id));
        for (const id of UMRAH_STEPS.flatMap(s => s.duaIds)) expect(ids).toContain(id);
    });

    it('links only to places that exist', () => {
        const places = Object.values(sections(tr)).flatMap(s => s.points.flatMap(p => p.place ?? []));
        expect(places.sort()).toEqual(Object.keys(UMRAH_PLACES).sort());
    });
});
