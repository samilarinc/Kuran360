import { ImageSize, VerseShareData } from '@/types';
import type { VerseVideoOptions } from './verseVideoGenerator';

export type { VerseVideoOptions } from './verseVideoGenerator';

/** Video encoding runs in the browser (WebCodecs), so check support up front. */
export const isVideoGenerationSupported = (): boolean =>
    typeof (globalThis as any).VideoEncoder !== 'undefined' && typeof (globalThis as any).AudioEncoder !== 'undefined';

/** The encoder library is large, so it is downloaded only when a video is made */
export const generateVerseVideo = async (
    imageUrl: string,
    verseData: VerseShareData,
    size: ImageSize,
    options?: VerseVideoOptions,
): Promise<string> => (await import('./verseVideoEncoder')).encodeVerseVideo(imageUrl, verseData, size, options);
