import React, { createContext, useContext, ReactNode } from 'react';
import { useAudioPlayer } from '@/hooks/useAudioPlayer';
import { useAndroidAutoMirror } from '@/hooks/useAndroidAutoMirror';
import { Verse as VerseType, AudioState } from '@/types';
import type { LockScreenCommand } from '@/services/audioPlayer';
import type { RepeatPlan, RepeatSession } from '@/utils/repeatSequence';

interface AudioContextType {
    audioState: AudioState;
    playVerse: (verse: VerseType) => Promise<void>;
    /** Reads a mushaf page from the selected reciter's whole-page file, then the pages after it */
    playPage: (pageNumber: number, fromVerse?: { surahNumber: number; number: number }) => Promise<void>;
    /** Reads on from a verse: from its place in the continuous page/surah recording when continuous reading is on, else verse by verse */
    playFromVerse: (verse: VerseType) => Promise<void>;
    /** toggleVerse that reads on from the verse (playFromVerse) */
    toggleFromVerse: (verse: VerseType) => Promise<void>;
    pause: () => Promise<void>;
    resume: () => Promise<void>;
    stop: () => Promise<void>;
    togglePlayPause: () => Promise<void>;
    /** Previous/next as on the media notification: verse (or page) before or after, restart when well into it */
    skip: (command: LockScreenCommand) => void;
    toggleVerse: (verse: VerseType) => Promise<void>;
    changePlaybackRate: (rate: number) => Promise<void>;
    setVersesForAutoplay: (verses: VerseType[]) => void;
    /** Repeats start..end of one surah: each verse perVerse times, the range rangeCycles rounds (0 = until stopped), gapMs of silence between plays */
    startRepeat: (surahNumber: number, plan: RepeatPlan) => Promise<void>;
    /** Other verses or counts for the running repeat session, without starting over */
    changeRepeat: (plan: RepeatPlan) => void;
    /** Ends the repeat session; playback goes on with the normal play mode */
    cancelRepeat: () => void;
    /** The running repeat session and where it is, or null */
    repeatSession: RepeatSession | null;
    playPreviewWithReciter: (verse: VerseType, reciterId: string) => Promise<void>;
    /** Playback position ticks (every ~100 ms) for the playing verse; returns the unsubscribe function. */
    subscribeToPosition: (listener: (verseId: string, positionMillis: number) => void) => () => void;
}

const AudioContext = createContext<AudioContextType | null>(null);

interface AudioProviderProps {
    children: ReactNode;
}

export const AudioProvider: React.FC<AudioProviderProps> = ({ children }) => {
    // Android Auto's playback shows in (and is controlled from) the same audio state
    const audioPlayer = useAndroidAutoMirror(useAudioPlayer());

    return (
        <AudioContext.Provider value={audioPlayer}>
            {children}
        </AudioContext.Provider>
    );
};

export const useGlobalAudio = (): AudioContextType => {
    const context = useContext(AudioContext);
    if (!context) {
        throw new Error('useGlobalAudio must be used within an AudioProvider');
    }
    return context;
};
