import type { Theme } from '@/theme';
import type { Verse } from '@/types';

export interface SubtitleWindowParams {
    verse: Verse | null;
    /** e.g. "Bakara · 255. Ayet" */
    title: string;
    translation: string;
    theme: Theme;
    isPlaying: boolean;
    /** settings.autoPipEnabled: Chrome may open the window on a tab switch while audio plays */
    autoOpen: boolean;
    /** The audio bar's own actions, for the window's control row */
    onPlayPause: () => void;
    onStop: () => void;
    onSkip: (command: 'previous' | 'next') => void;
}

export interface SubtitleWindowState {
    /** false where there is no floating subtitle window (native apps, browsers without Document PiP) */
    supported: boolean;
    isOpen: boolean;
    toggle: () => void;
}

const noop = () => { };

// Native apps have no subtitle window; see useSubtitleWindow.web.ts
export const useSubtitleWindow = (_params: SubtitleWindowParams): SubtitleWindowState => ({
    supported: false,
    isOpen: false,
    toggle: noop,
});
