jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn() }));
jest.mock('firebase/firestore', () => ({ doc: jest.fn(), getDoc: jest.fn(), setDoc: jest.fn() }));
jest.mock('@/services/firebase', () => ({ db: {} }));

import { formatClock, parseYouTubeLink } from '@/services/talks';

describe('parseYouTubeLink', () => {
    it('reads playlists, also from a video opened in one', () => {
        expect(parseYouTubeLink('https://www.youtube.com/playlist?list=PLabcdef123')).toEqual({ kind: 'playlist', id: 'PLabcdef123' });
        expect(parseYouTubeLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabcdef123&index=3')).toEqual({ kind: 'playlist', id: 'PLabcdef123' });
    });

    it('reads single videos in their link shapes', () => {
        const video = { kind: 'video', id: 'dQw4w9WgXcQ' };
        expect(parseYouTubeLink('https://youtu.be/dQw4w9WgXcQ?t=42')).toEqual(video);
        expect(parseYouTubeLink('youtube.com/watch?v=dQw4w9WgXcQ')).toEqual(video);
        expect(parseYouTubeLink('https://m.youtube.com/shorts/dQw4w9WgXcQ')).toEqual(video);
        expect(parseYouTubeLink('https://www.youtube.com/embed/dQw4w9WgXcQ')).toEqual(video);
        // A mix is YouTube's own endless list, not a series: the video is meant
        expect(parseYouTubeLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ')).toEqual(video);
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
