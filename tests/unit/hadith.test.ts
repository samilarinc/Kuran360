import { getHadith, parseHadithIndex, pickDailyHadith, searchHadiths } from '@/services/hadith';

jest.mock('react-native', () => ({ Platform: { OS: 'web' } }));

const RAW = {
    chunkSize: 2,
    topics: [[1, 0, 'Ahlak'], [2, 1, 'Övülen Ahlak'], [3, 1, 'Yerilen Ahlak'], [4, 0, 'İbadet']] as [number, number, string][],
    hadiths: [[10, 'Hayâ imandandır', [2, 3]], [11, 'Her iyilik bir sadakadır', [2]], [12, 'Namaz nurdur', [4]]] as [number, string, number[]][],
};

describe('hadith index', () => {
    const index = parseHadithIndex(RAW);

    it('counts a hadith once in the topic above its subtopics', () => {
        expect(index.topics.get(1)!.count).toBe(2);
        expect(index.byTopic.get(1)!.map(h => h.id)).toEqual([10, 11]);
        expect(index.byTopic.get(3)!.map(h => h.id)).toEqual([10]);
    });

    it('lists the roots and subtopics in order', () => {
        expect(index.children.get(0)!.map(topic => topic.id)).toEqual([1, 4]);
        expect(index.children.get(1)!.map(topic => topic.id)).toEqual([2, 3]);
    });

    it('searches without minding accents and letter case', () => {
        expect(searchHadiths(index.hadiths, 'HAYA iman').map(h => h.id)).toEqual([10]);
    });
});

it('changes the daily hadith at local midnight', () => {
    const list = ['a', 'b', 'c'];
    const morning = pickDailyHadith(list, new Date(2026, 11, 28, 0, 1));
    expect(pickDailyHadith(list, new Date(2026, 11, 28, 23, 59))).toBe(morning);
    expect(pickDailyHadith(list, new Date(2026, 11, 29, 0, 1))).not.toBe(morning);
    expect(pickDailyHadith([], new Date())).toBeNull();
});

it('reads a hadith from its chunk, and asks again after a failure', async () => {
    const fetchMock = jest.fn()
        .mockResolvedValueOnce({ ok: false, status: 500 })
        .mockResolvedValueOnce({ ok: true, json: async () => RAW })
        .mockResolvedValueOnce({ ok: true, json: async () => [{ id: 12, text: 'Namaz nurdur' }] });
    globalThis.fetch = fetchMock as any;
    await expect(getHadith('tr', 12)).rejects.toThrow('HTTP 500');
    expect(await getHadith('tr', 12)).toMatchObject({ id: 12 });
    expect(await getHadith('tr', 99)).toBeNull();
    expect(fetchMock.mock.calls.map(call => call[0])).toEqual(['/hadith-data/tr/index.json', '/hadith-data/tr/index.json', '/hadith-data/tr/1.json']);
});
