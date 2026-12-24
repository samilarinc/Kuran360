jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn() }));
jest.mock('firebase/firestore', () => ({ doc: jest.fn(), getDoc: jest.fn(), setDoc: jest.fn() }));
jest.mock('@/services/firebase', () => ({ db: {} }));

import { EMPTY_TALKS, formatClock, normalizeTalks, parseYouTubeLink } from '@/services/talks';

describe('parseYouTubeLink', () => {
    it('reads the start time and the video a playlist link names', () => {
        expect(parseYouTubeLink('https://youtu.be/x7kSZNt5Jdw?t=2127')).toEqual({ kind: 'video', id: 'x7kSZNt5Jdw', videoId: 'x7kSZNt5Jdw', start: 2127 });
        expect(parseYouTubeLink('https://youtu.be/x7kSZNt5Jdw?si=abc&t=35m27s')?.start).toBe(2127);
        expect(parseYouTubeLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1h0m5s')?.start).toBe(3605);
        expect(parseYouTubeLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ')?.start).toBeUndefined();
        expect(parseYouTubeLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabcdef123&t=90')).toEqual({ kind: 'playlist', id: 'PLabcdef123', videoId: 'dQw4w9WgXcQ', start: 90 });
    });

    it('reads playlists, also from a video opened in one', () => {
        expect(parseYouTubeLink('https://www.youtube.com/playlist?list=PLabcdef123')).toMatchObject({ kind: 'playlist', id: 'PLabcdef123' });
        expect(parseYouTubeLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabcdef123&index=3')).toMatchObject({ kind: 'playlist', id: 'PLabcdef123' });
    });

    it('reads single videos in their link shapes', () => {
        const video = { kind: 'video', id: 'dQw4w9WgXcQ' };
        expect(parseYouTubeLink('https://youtu.be/dQw4w9WgXcQ?t=42')).toMatchObject(video);
        expect(parseYouTubeLink('youtube.com/watch?v=dQw4w9WgXcQ')).toMatchObject(video);
        expect(parseYouTubeLink('https://m.youtube.com/shorts/dQw4w9WgXcQ')).toMatchObject(video);
        expect(parseYouTubeLink('https://www.youtube.com/embed/dQw4w9WgXcQ')).toMatchObject(video);
        // A mix is YouTube's own endless list, not a series: the video is meant
        expect(parseYouTubeLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ')).toMatchObject(video);
    });

    it('turns down other links', () => {
        expect(parseYouTubeLink('https://vimeo.com/123456')).toBeNull();
        expect(parseYouTubeLink('not a link')).toBeNull();
        expect(parseYouTubeLink('https://www.youtube.com/@somechannel')).toBeNull();
    });
});

describe('formatClock', () => {
    it('shows minutes, and hours when there are any', () => {
        expect(formatClock(65)).toBe('1:05');
        expect(formatClock(3723)).toBe('1:02:03');
    });
});

describe('removeSeries', () => {
    it('drops the notes, marks and positions of videos no other series holds', () => {
        const { removeSeries, EMPTY_TALKS } = require('@/services/talks');
        const item = (videoId: string) => ({ videoId, title: videoId, thumbnail: '', seconds: 0 });
        const state = {
            ...EMPTY_TALKS,
            series: [
                { id: 'PL1', kind: 'playlist', title: 'A', items: [item('aaaaaa'), item('shared')], complete: true, addedAt: 1 },
                { id: 'v:shared', kind: 'video', title: 'B', items: [item('shared')], complete: true, addedAt: 2 },
            ],
            watched: { aaaaaa: 1, shared: 2 },
            positions: { aaaaaa: 30, shared: 40 },
            notes: { aaaaaa: [{ id: 'n1', text: 'x', at: 3, createdAt: 1 }], shared: [{ id: 'n2', text: 'y', at: 4, createdAt: 1 }] },
        };
        const next = removeSeries(state, 'PL1');
        expect(next.series.map((s: any) => s.id)).toEqual(['v:shared']);
        expect(next.watched).toEqual({ shared: 2 });
        expect(next.positions).toEqual({ shared: 40 });
        expect(Object.keys(next.notes)).toEqual(['shared']);
    });
});

describe('seriesProgress', () => {
    const { seriesProgress, EMPTY_TALKS } = require('@/services/talks');
    const item = (videoId: string, seconds: number) => ({ videoId, title: videoId, thumbnail: '', seconds });

    it('counts running time, a video left halfway by its place', () => {
        const series = { id: 'PL1', kind: 'playlist', title: 'A', items: [item('a', 600), item('b', 600), item('c', 1200)], complete: true, addedAt: 1 };
        const state = { ...EMPTY_TALKS, series: [series], watched: { a: 1 }, positions: { b: 300, c: 0 } };
        expect(seriesProgress(series, state)).toEqual({ done: 1, count: 3, share: 900 / 2400, left: 1500 });
    });

    it('falls back to the watched count when no duration is known', () => {
        const series = { id: 'PL2', kind: 'playlist', title: 'B', items: [item('a', 0), item('b', 0)], complete: true, addedAt: 1 };
        const state = { ...EMPTY_TALKS, series: [series], watched: { b: 1 }, positions: {} };
        expect(seriesProgress(series, state)).toEqual({ done: 1, count: 2, share: 0.5, left: null });
    });
});

describe('normalizeTalks', () => {
    const item = { videoId: 'x7kSZNt5Jdw', title: 'Ders', thumbnail: '', seconds: 60 };
    const series = { id: 'PLabcdef123', kind: 'playlist', title: 'Seri', items: [item], complete: true, addedAt: 1 };

    it('keeps a good state as it is', () => {
        const state = {
            series: [series], watched: { [item.videoId]: 5 }, positions: {}, updatedAt: 9,
            notes: { [item.videoId]: [{ id: 'n', at: 3, text: 'not', createdAt: 1 }] },
        };
        expect(normalizeTalks(state)).toEqual(state);
    });

    it('drops video ids that would break out of the player page, and broken entries', () => {
        const bad = '</script><script>alert(1)</script>';
        const state = normalizeTalks({
            series: [{ ...series, items: [{ ...item, videoId: bad }, item, null] }, null, { id: 'x' }],
            watched: { [bad]: 1 }, notes: { [item.videoId]: [null] }, updatedAt: 'x',
        });
        expect(state.series).toEqual([series]);
        expect(state.watched).toEqual({});
        expect(state.notes).toEqual({ [item.videoId]: [] });
        expect(normalizeTalks(null)).toBe(EMPTY_TALKS);
    });
});
