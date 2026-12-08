jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn() }));
jest.mock('firebase/firestore', () => ({ doc: jest.fn(), getDoc: jest.fn(), setDoc: jest.fn() }));
jest.mock('@/services/firebase', () => ({ db: {} }));

import { formatClock, parseYouTubeLink } from '@/services/talks';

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
