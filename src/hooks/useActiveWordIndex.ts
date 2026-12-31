import { useCallback, useEffect, useRef, useState } from 'react';
import { Verse } from '@/types';
import { useAudioSelector, type useGlobalAudio } from '@/contexts/AudioContext';
import { useSettings } from '@/contexts/SettingsContext';
import { getWordSegments } from '@/utils/arabicText';
import { getActiveWordIndex, getVerseWordStarts } from '@/services/wordTimings';
import { extrapolatePosition, steadyPosition } from '@/utils/playbackFollow';

export interface ActiveWord {
    /** Index in getWordSegments order. */
    index: number;
    /** Audio time already spent in this word when it became active (negative: it starts shortly). */
    elapsedMs: number;
    /** How long the word is recited, in audio time. */
    durationMs: number;
    /** False while paused, so the highlight can freeze instead of disappearing. */
    isPlaying: boolean;
}

// The last word has no following word to end at
const FALLBACK_LAST_WORD_MS = 1500;
const EXTRAPOLATE_INTERVAL_MS = 40;
// Further back than this is a real jump (restart, seek); less is the reports' jitter against the clock
const BACKWARD_TOLERANCE_MS = 800;

const selectSubscribe = (audio: ReturnType<typeof useGlobalAudio>) => audio.subscribeToPosition;

/**
 * The word being recited while this verse plays (or is paused), else null.
 * Also null for reciters without word timings, so callers simply don't highlight anything.
 */
export const useActiveWord = (verse: Verse): ActiveWord | null => {
    const { settings } = useSettings();
    // Null for every verse but the one playing, so the others don't redraw as the audio changes
    const audioState = useAudioSelector(useCallback(
        audio => (audio.audioState.currentVerse?.id === verse.id && !audio.audioState.fromCar ? audio.audioState : null),
        [verse.id],
    ));
    const subscribeToPosition = useAudioSelector(selectSubscribe);
    const isCurrent = !!audioState && settings.wordTrackingEnabled;
    const [starts, setStarts] = useState<number[] | null>(null);
    const [active, setActive] = useState<Omit<ActiveWord, 'isPlaying'> | null>(null);
    // Position the highlight has reached; outlives the effect, which restarts on pause and resume
    const shownMsRef = useRef(0);

    // Timings load only once this verse plays (and once per reciter: the file is cached)
    useEffect(() => {
        if (!isCurrent) return;
        let cancelled = false;
        void getVerseWordStarts(settings.selectedReciter, verse.surahNumber, verse.number).then(result => {
            // Timings were built for one word split; if the verse data has since changed, highlight nothing
            if (!cancelled) setStarts(result?.length === getWordSegments(verse).length ? result : null);
        });
        return () => { cancelled = true; };
    }, [isCurrent, settings.selectedReciter, verse]);

    const audioDuration = audioState?.duration;
    const isPlaying = !!audioState?.isPlaying;
    const playbackRate = settings.playbackRate;
    useEffect(() => {
        if (!isCurrent || !starts) {
            shownMsRef.current = 0;
            setActive(null);
            return;
        }
        // Only re-renders when the word changes, not on every tick
        const moveTo = (reportedMillis: number) => {
            const positionMillis = steadyPosition(shownMsRef.current, reportedMillis, BACKWARD_TOLERANCE_MS);
            shownMsRef.current = positionMillis;
            const index = getActiveWordIndex(starts, positionMillis);
            setActive(prev => {
                if (prev?.index === index) return prev;
                const end = index + 1 < starts.length ? starts[index + 1] : audioDuration || starts[index] + FALLBACK_LAST_WORD_MS;
                return { index, elapsedMs: positionMillis - starts[index], durationMs: Math.max(end - starts[index], 1) };
            });
        };

        // The player reports its position only every 100-250 ms (web ignores the interval), which would make
        // the highlight lag behind the voice; between reports the position is extrapolated from the clock.
        let lastTick: { position: number; at: number } | null = null;
        const unsubscribe = subscribeToPosition((verseId, positionMillis) => {
            if (verseId !== verse.id) return;
            lastTick = { position: positionMillis, at: Date.now() };
            moveTo(positionMillis);
        });
        const timer = isPlaying
            ? setInterval(() => {
                if (lastTick) moveTo(extrapolatePosition(lastTick.position, Date.now() - lastTick.at, playbackRate));
            }, EXTRAPOLATE_INTERVAL_MS)
            : null;
        return () => {
            unsubscribe();
            if (timer) clearInterval(timer);
        };
    }, [isCurrent, isPlaying, starts, subscribeToPosition, verse.id, audioDuration, playbackRate]);

    return isCurrent && active ? { ...active, isPlaying } : null;
};
