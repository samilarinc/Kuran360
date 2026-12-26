import React, { createContext, ReactNode, useCallback, useContext, useMemo } from 'react';
import { CircleDot, SkipForward, Repeat, Repeat1, ListEnd, type LucideIcon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useSubtitleWindow } from '@/hooks/useSubtitleWindow';
import type { SubtitleWindowState } from '@/hooks/useSubtitleWindow';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme } from '@/contexts/ThemeContext';
import { getSurahNameByNumber } from '@/utils/surahName';
import { AppSettings } from '@/types';

export type PlayMode = 'singleVerse' | AppSettings['audioPlayMode'];
export type PagePlayMode = AppSettings['pagePlayMode'];

// Tapping the audio bar's mode button cycles through these in order. 'singleVerse' is autoplay off;
// it also sets stopAtEnd because the player applies the end-of-surah mode even without autoplay.
export const PLAY_MODES: { key: PlayMode; Icon: LucideIcon; settings: Partial<AppSettings> }[] = [
    { key: 'singleVerse', Icon: CircleDot, settings: { autoplayEnabled: false, audioPlayMode: 'stopAtEnd' } },
    { key: 'nextSurah', Icon: SkipForward, settings: { autoplayEnabled: true, audioPlayMode: 'nextSurah' } },
    { key: 'loopSurah', Icon: Repeat, settings: { autoplayEnabled: true, audioPlayMode: 'loopSurah' } },
    { key: 'stopAtEnd', Icon: ListEnd, settings: { autoplayEnabled: true, audioPlayMode: 'stopAtEnd' } },
    { key: 'loopVerse', Icon: Repeat1, settings: { autoplayEnabled: true, audioPlayMode: 'loopVerse' } },
];

// While a page is read from continuous page audio the modes are these instead (settings.pagePlayMode)
export const PAGE_PLAY_MODES: { key: PagePlayMode; Icon: LucideIcon }[] = [
    { key: 'stopAtPage', Icon: CircleDot },
    { key: 'stopAtSurah', Icon: ListEnd },
    { key: 'continue', Icon: SkipForward },
    { key: 'loopPage', Icon: Repeat1 },
];

// Chosen from a list: seven rates are too many to cycle through with taps
export const PLAYBACK_RATES = [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0];

// loopVerse repeats regardless of autoplay, so autoplay off only means 'singleVerse' for the other modes
const getPlayMode = ({ autoplayEnabled, audioPlayMode }: AppSettings): PlayMode =>
    !autoplayEnabled && audioPlayMode !== 'loopVerse' ? 'singleVerse' : audioPlayMode;

interface AudioControlsContextType {
    /** e.g. "Sayfa 440 · Bakara · 255. Ayet"; empty while nothing plays */
    title: string;
    /** The floating subtitle window (web): one window for the whole app, whichever control opens it */
    subtitles: SubtitleWindowState;
    playMode: PlayMode;
    pagePlayMode: PagePlayMode;
    setPlayMode: (mode: PlayMode) => void;
    setPagePlayMode: (mode: PagePlayMode) => void;
    setPlaybackRate: (rate: number) => Promise<void>;
    /** Switches verse tracking and returns whether it is now on */
    toggleTracking: () => Promise<boolean>;
    goToPlayingVerse: () => void;
}

const AudioControlsContext = createContext<AudioControlsContextType | null>(null);

/**
 * The audio controls shared by the audio bar and the mushaf page's audio sheet: their state and handlers, and the
 * subtitle window. It stays mounted while the audio bar itself is hidden (mushaf page view), so the subtitle window
 * and its automatic picture-in-picture keep working there. Needs AudioProvider, SettingsProvider and the navigation
 * helpers above it.
 */
export const AudioControlsProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const { audioState, togglePlayPause, stop, skip, changePlaybackRate } = useGlobalAudio();
    const { settings, updateSettings } = useSettings();
    const { theme } = useTheme();
    const { t } = useTranslation();
    const { goToSurahVerse, currentEntry } = useNavigationHelpers();

    const verse = audioState.currentVerse;
    // A whole-page recording names its page, and the verse being read once that is known
    const page = audioState.page;
    const title = useMemo(() => {
        if (!verse) return '';
        const verseTitle = `${getSurahNameByNumber(t, verse.surahNumber)} · ${t('audioBar.verse', { number: verse.number })}`;
        if (!page) return verseTitle;
        const pageTitle = t('audioBar.page', { number: page.number });
        return page.verseKnown ? `${pageTitle} · ${verseTitle}` : pageTitle;
    }, [verse, page, t]);

    const translation = verse ? verse.allTranslations?.[settings.favoriteTranslation] || verse.translation || '' : '';
    const subtitles = useSubtitleWindow({
        verse, title, translation, theme,
        // Loading the next verse counts as playing, so the window's play/pause doesn't flicker between verses
        isPlaying: audioState.isPlaying || audioState.isLoading,
        autoOpen: settings.autoPipEnabled,
        onPlayPause: togglePlayPause,
        onStop: stop,
        onSkip: skip,
    });

    const setPlayMode = useCallback((mode: PlayMode) => {
        const entry = PLAY_MODES.find(m => m.key === mode);
        if (entry) updateSettings(entry.settings);
    }, [updateSettings]);
    const setPagePlayMode = useCallback((mode: PagePlayMode) => updateSettings({ pagePlayMode: mode }), [updateSettings]);

    const setPlaybackRate = useCallback(async (rate: number) => {
        updateSettings({ playbackRate: rate });
        await changePlaybackRate(rate);
    }, [updateSettings, changePlaybackRate]);

    const screen = (currentEntry as { screen?: string }).screen;
    const toggleTracking = useCallback(async () => {
        const enabled = !settings.audioTrackingEnabled;
        updateSettings({ audioTrackingEnabled: enabled });
        // When enabling tracking, jump to the currently playing verse. The page view stays and turns to the page
        // being read itself.
        if (enabled && verse && screen !== 'QuranPage') {
            await goToSurahVerse(verse.surahNumber, verse.number - 1);
        }
        return enabled;
    }, [settings.audioTrackingEnabled, updateSettings, verse, goToSurahVerse, screen]);

    const goToPlayingVerse = useCallback(() => {
        if (verse) void goToSurahVerse(verse.surahNumber, verse.number - 1);
    }, [verse, goToSurahVerse]);

    const playMode = getPlayMode(settings);
    const value = useMemo<AudioControlsContextType>(() => ({
        title, subtitles, playMode, pagePlayMode: settings.pagePlayMode,
        setPlayMode, setPagePlayMode, setPlaybackRate, toggleTracking, goToPlayingVerse,
    }), [title, subtitles, playMode, settings.pagePlayMode, setPlayMode, setPagePlayMode, setPlaybackRate, toggleTracking, goToPlayingVerse]);

    return <AudioControlsContext.Provider value={value}>{children}</AudioControlsContext.Provider>;
};

export const useAudioControls = (): AudioControlsContextType => {
    const context = useContext(AudioControlsContext);
    if (!context) throw new Error('useAudioControls must be used within an AudioControlsProvider');
    return context;
};
