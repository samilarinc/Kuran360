import { useCallback, useEffect, useRef, useState } from 'react';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { isSpeaking, isTtsAvailable, onSpeakingChange, speakTexts, stopSpeaking } from '@/services/tts';
import type { SpeechLanguage } from '@/utils/speechText';

/**
 * Reading a list of texts aloud from a screen: which one is being read (null while silent), start and stop.
 * Starting stops the recitation; a recitation starting stops the reading, and so does leaving the screen.
 */
export const useReadAloud = () => {
    const { audioState, stop: stopRecitation } = useGlobalAudio();
    const [activeIndex, setActiveIndex] = useState<number | null>(null);
    const ownSession = useRef(false);

    // Stopped from elsewhere (another screen started reading, or stopSpeaking)
    useEffect(() => onSpeakingChange(speaking => {
        if (!speaking && ownSession.current) {
            ownSession.current = false;
            setActiveIndex(null);
        }
    }), []);

    const stop = useCallback(() => {
        if (ownSession.current) stopSpeaking();
        ownSession.current = false;
        setActiveIndex(null);
    }, []);

    useEffect(() => () => {
        if (ownSession.current) stopSpeaking();
    }, []);

    const recitationOn = audioState.isPlaying || audioState.isLoading;
    const wasRecitationOn = useRef(recitationOn);
    useEffect(() => {
        if (recitationOn && !wasRecitationOn.current) stop();
        wasRecitationOn.current = recitationOn;
    }, [recitationOn, stop]);

    const start = useCallback((texts: string[], language: SpeechLanguage, onEnd?: () => void) => {
        if (recitationOn) void stopRecitation();
        speakTexts(texts, language, {
            onItem: index => setActiveIndex(index),
            onEnd: () => {
                ownSession.current = false;
                setActiveIndex(null);
                onEnd?.();
            },
        });
        // An empty list ends at once
        ownSession.current = isSpeaking();
    }, [recitationOn, stopRecitation]);

    return { available: isTtsAvailable(), activeIndex, speaking: activeIndex !== null, start, stop };
};
