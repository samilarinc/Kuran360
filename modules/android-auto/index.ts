import { requireOptionalNativeModule } from 'expo';

/** Per play mode: the label Android Auto shows */
export type AutoPlayMode = 'nextSurah' | 'loopSurah' | 'stopAtEnd' | 'loopVerse';

/** What the car's media browser shows and plays; sent whenever the settings or the language change. */
export interface AutoState {
    /** Translated names of the 114 surahs, in order */
    surahs: string[];
    reciters: { id: string; name: string; folder: string }[];
    reciterId: string;
    speed: number;
    mode: AutoPlayMode;
    /** Verses saved in the app, newest first: [surah, verse] */
    bookmarks: [number, number][];
    /**
     * Where the offline verse files are (services/offlineAudio.ts, a file:// URI): <audioDir><reciter id>/<SSSAAA>.mp3.
     * A verse found there plays from the file instead of the network.
     */
    audioDir?: string;
    labels: {
        /** The error shown when a verse that isn't downloaded can't be reached */
        offline: string;
        resume: string;
        recents: string;
        saved: string;
        /** Plays a surah from its first verse */
        playAll: string;
        prevSurah: string;
        nextSurah: string;
        repeatVerse: string;
        surahs: string;
        juz: string;
        /** `%d` is the juz number */
        juzN: string;
        settings: string;
        reciter: string;
        speed: string;
        playMode: string;
        /** `%d` is the verse number */
        verseN: string;
        /** `%d` is the verse count */
        verseCount: string;
        modes: Record<AutoPlayMode, string>;
    };
}

/** Settings changed from the car since the last call to takeCarChanges */
export interface AutoCarChanges {
    reciterId?: string;
    speed?: number;
    mode?: AutoPlayMode;
}

/** What the car is playing: a verse of a surah, playing or paused */
export interface AutoPlayback {
    surah: number;
    verse: number;
    isPlaying: boolean;
    /** Milliseconds into the verse when this was sent (not ticking); missing on older builds */
    position?: number;
    /** The verse's length in milliseconds; 0 or missing while unknown */
    duration?: number;
}

/** Event payload: empty ({}) when the car has nothing queued */
export type AutoPlaybackEvent = Partial<AutoPlayback>;

interface AndroidAutoModule {
    setState(json: string): Promise<void>;
    /** Stores the translation shown under the verse in the car: { "1": ["verse 1 text", ...], ... } */
    setMeal(json: string): Promise<void>;
    /** The changes made in the car's settings since the last call, as JSON (AutoCarChanges); empty object when none */
    takeCarChanges(): string;
    /** True when reciter folders may be absolute URLs; missing on builds that only play from kuran360.com */
    supportsReciterUrls?(): boolean;
    /** What the car plays now, or null; missing on builds before the phone followed the car */
    getAutoPlayback?(): AutoPlayback | null;
    /** Pauses the car's player */
    pauseAutoPlayback?(): Promise<void>;
    /** Resumes the car's player */
    resumeAutoPlayback?(): Promise<void>;
    /** True while a car is connected: verses started on the phone then play in the car's player */
    isAutoActive?(): boolean;
    /** Plays a verse (and its surah on from it) in the car's player */
    playOnAuto?(surah: number, verse: number): Promise<void>;
    /** Next (true) or previous verse in the car's queue */
    skipAutoPlayback?(forward: boolean): Promise<void>;
    addListener?(event: 'onAutoPlayback', listener: (event: AutoPlaybackEvent) => void): { remove(): void };
}

/** Android only; null elsewhere */
export const AndroidAuto = requireOptionalNativeModule<AndroidAutoModule>('AndroidAuto');
