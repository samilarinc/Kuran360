jest.mock('@/utils/audioUrls', () => ({ getWordTimingsUrl: (id: string) => `https://x/${id}.json` }));

describe('getVerseWordStarts', () => {
    const load = () => {
        jest.resetModules();
        return require('@/services/wordTimings').getVerseWordStarts as (r: string, s: number, v: number) => Promise<number[] | null>;
    };

    afterEach(() => { delete (global as any).fetch; });

    it('retries after a failed fetch', async () => {
        const get = load();
        (global as any).fetch = jest.fn()
            .mockRejectedValueOnce(new Error('offline'))
            .mockResolvedValueOnce({ ok: true, json: async () => ({ '1:1': [0, 500] }) });
        expect(await get('r', 1, 1)).toBeNull();
        expect(await get('r', 1, 1)).toEqual([0, 500]);
    });

    it('retries after a server error but remembers a 404', async () => {
        const get = load();
        const fetchMock = jest.fn()
            .mockResolvedValueOnce({ ok: false, status: 503 })
            .mockResolvedValueOnce({ ok: false, status: 404 });
        (global as any).fetch = fetchMock;
        await get('r', 1, 1);
        await get('r', 1, 1);
        await get('r', 1, 1);
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });
});
