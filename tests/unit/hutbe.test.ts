import { buildSermonText, groupByMonth, noteMark, paragraphVerses, parseSermonIndex, Sermon, SermonEntry } from '@/services/hutbe';

jest.mock('react-native', () => ({ Platform: { OS: 'web' } }));

const mockStored = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: jest.fn(async (key: string) => mockStored.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => { mockStored.set(key, value); }),
}));

const entry = (id: string, text = true): SermonEntry => ({ id, date: id.slice(0, 10), title: `Hutbe ${id}`, pdf: 'p', audio: 'a', text });

const sermon = (id: string): Sermon => ({
    id, date: id.slice(0, 10), title: 'Muhasebe', pdf: 'p', audio: 'a',
    sections: [
        { heading: 'Muhterem Müslümanlar!', paragraphs: [[{ t: 'Zaman akıp gidiyor.' }]] },
        { heading: 'Aziz Müminler!', paragraphs: [[{ t: 'Rabbimiz, ' }, { t: '“Sakının.”', b: true }, { n: 1 }, { t: ' buyurur.' }, { n: 2 }, { n: 1 }]] },
    ],
    notes: [{ text: 'Haşr, 59/18.', verses: [{ surah: 59, from: 18, to: 18 }] }, { text: 'Tirmizî, Birr, 55.' }],
});

it('lists the verses a paragraph refers to once each', () => {
    const { sections, notes } = sermon('2026-12-25');
    expect(paragraphVerses(sections[1].paragraphs[0], notes)).toEqual([{ surah: 59, from: 18, to: 18 }]);
    expect(paragraphVerses(sections[0].paragraphs[0], notes)).toEqual([]);
});

it('writes the sermon as a message with its marks, footnotes and address', () => {
    expect(buildSermonText(sermon('2026-12-25'), '25 Aralık 2026 Cuma')).toBe([
        'Muhasebe\n25 Aralık 2026 Cuma',
        'Muhterem Müslümanlar!',
        'Zaman akıp gidiyor.',
        'Aziz Müminler!',
        'Rabbimiz, “Sakının.”[1] buyurur.[2][1]',
        '[1] Haşr, 59/18.\n[2] Tirmizî, Birr, 55.',
        'Din Hizmetleri Genel Müdürlüğü\nhttps://kuran360.com/cuma-hutbesi/2026-12-25',
    ].join('\n\n'));
    expect(noteMark(12)).toBe('¹²');
});

it('groups the archive by month and refuses anything but an index', () => {
    const entries = parseSermonIndex({ sermons: [entry('2026-12-25'), entry('2026-12-18'), entry('2026-11-27'), { id: 5 }] });
    expect(groupByMonth(entries).map(({ month, entries: list }) => [month, list.length])).toEqual([['2026-12', 2], ['2026-11', 1]]);
    expect(() => parseSermonIndex('<html>')).toThrow();
});

describe('opening a sermon', () => {
    const files: Record<string, unknown> = {};
    let online = true;
    /** A new launch of the app: nothing in memory, the device storage as it was */
    const launch = (): typeof import('@/services/hutbe') => {
        let service: any;
        jest.isolateModules(() => { service = require('@/services/hutbe'); });
        return service;
    };

    beforeEach(() => {
        mockStored.clear();
        online = true;
        for (const key of Object.keys(files)) delete files[key];
        files['/hutbe/index.json'] = { sermons: [entry('2026-12-25'), entry('2026-12-18'), entry('2026-12-11', false)] };
        files['/hutbe/2026-12-25.json'] = sermon('2026-12-25');
        files['/hutbe/2026-12-18.json'] = sermon('2026-12-18');
        globalThis.fetch = jest.fn(async (url: string) => {
            if (!online) throw new TypeError('offline');
            return url in files ? { ok: true, json: async () => files[url] } : { ok: false, status: 404 };
        }) as any;
    });

    it('opens the newest without an id, one by its id, and only the PDF of one without text', async () => {
        const service = launch();
        expect((await service.openSermon())?.sermon?.id).toBe('2026-12-25');
        expect((await service.openSermon('2026-12-18'))?.sermon?.id).toBe('2026-12-18');
        expect(await service.openSermon('2026-12-11')).toMatchObject({ entry: { id: '2026-12-11' }, sermon: null });
        expect(await service.openSermon('2020-01-03')).toBeNull();
    });

    it('opens what was read before when offline', async () => {
        await launch().openSermon('2026-12-18');
        online = false;
        const service = launch();
        // The newest was never opened, so its text isn't here: the one that is opens instead
        expect((await service.openSermon())?.sermon?.id).toBe('2026-12-18');
        expect((await service.openSermon('2026-12-18'))?.sermon?.id).toBe('2026-12-18');
        await expect(service.openSermon('2026-12-25')).rejects.toThrow();
        await expect(service.openSermon('2027-01-01')).rejects.toThrow();
    });

    it('fails offline with nothing kept, and when the site answers with its own page', async () => {
        online = false;
        await expect(launch().openSermon()).rejects.toThrow();
        online = true;
        files['/hutbe/index.json'] = '<!DOCTYPE html>';
        await expect(launch().openSermon()).rejects.toThrow();
    });
});
