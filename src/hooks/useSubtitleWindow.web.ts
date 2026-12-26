import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TRANSLATION_FONT_FAMILY } from '@/constants/fonts';
import type { Theme } from '@/theme';
import type { SubtitleWindowParams, SubtitleWindowState } from './useSubtitleWindow';

/*
 * Subtitle window on the web: a small always-on-top Document Picture-in-Picture window that shows the
 * translation of the verse being recited, so it can be followed from another tab or app.
 * Only Chromium desktop browsers (Chrome/Edge 116+) have Document PiP; elsewhere the hook reports
 * unsupported and the translation goes to the browser's media controls instead (see audioPlayer.web.ts).
 * The window carries a small control row wired to the audio bar's actions. Stopping from there ends playback, and
 * with it the subtitle: the window closes as it does when the audio bar stops. Closing the window leaves audio alone.
 */

const WINDOW_WIDTH = 440;
const WINDOW_HEIGHT = 170;
const TEXT_MAX_SIZE = 30;
/** Below this the title row gives its place to the text and shows only under the pointer */
const TEXT_ROOMY_SIZE = 15;
const TEXT_MIN_SIZE = 11;
/** For a verse too long for the window even at the smallest size, which then scrolls */
const TEXT_SCROLL_SIZE = 13;

type DocumentPip = {
    requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>;
    window: Window | null;
};

const getDocumentPip = (): DocumentPip | undefined =>
    typeof window !== 'undefined' ? (window as any).documentPictureInPicture : undefined;

// lucide icons (skip-back, play, pause, square, skip-forward), drawn as the audio bar draws them
const svg = (body: string, filled = false) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="15" height="15" fill="${filled ? 'currentColor' : 'none'}" `
    + `stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICONS = {
    previous: svg('<polygon points="19 20 9 12 19 4 19 20"/><line x1="5" x2="5" y1="19" y2="5"/>'),
    play: svg('<polygon points="6 3 20 12 6 21 6 3"/>', true),
    pause: svg('<rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/>', true),
    stop: svg('<rect width="18" height="18" x="3" y="3" rx="2"/>', true),
    next: svg('<polygon points="5 4 15 12 5 20 5 4"/><line x1="19" x2="19" y1="5" y2="19"/>'),
};
type ControlKey = 'previous' | 'playPause' | 'next' | 'stop';

// The app's web fonts are @font-face rules added by expo-font; the PiP window is a separate document
const collectFontFaces = () => {
    const rules: string[] = [];
    Array.from(document.styleSheets).forEach(sheet => {
        try {
            Array.from(sheet.cssRules).forEach(rule => {
                if (rule instanceof CSSFontFaceRule) rules.push(rule.cssText);
            });
        } catch {
            // Cross-origin stylesheet: its rules can't be read and hold none of our fonts
        }
    });
    return rules.join('\n');
};

const buildCss = (theme: Theme) => `
${collectFontFaces()}
html, body { margin: 0; height: 100%; }
body {
    background: ${theme.background};
    color: ${theme.text};
    font-family: ${JSON.stringify(TRANSLATION_FONT_FAMILY)}, Georgia, serif;
    display: flex; flex-direction: column;
    box-sizing: border-box; padding: 12px 16px 14px;
}
.head { display: flex; align-items: center; gap: 8px; flex: none; }
.title {
    font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase;
    color: ${theme.accent}; font-weight: 600;
    flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.controls { display: flex; align-items: center; gap: 2px; flex: none; margin-right: -6px; }
.controls button {
    display: grid; place-items: center; width: 26px; height: 26px; padding: 0;
    border: 0; border-radius: 6px; background: transparent; cursor: pointer;
    color: ${theme.textSecondary};
}
.controls button:hover { color: ${theme.text}; background: ${theme.border}; }
.controls button:focus-visible { outline: 2px solid ${theme.accent}; outline-offset: 1px; }
.controls button.playPause { color: ${theme.iconPrimary}; }
.controls .gap { width: 6px; }
.rule { height: 1px; width: 36px; background: ${theme.accent}; margin: 6px 0 10px; flex: none; }
.text {
    flex: 1; min-height: 0; overflow-y: auto; line-height: 1.45;
    scrollbar-width: thin; scrollbar-color: rgba(140,140,140,0.5) transparent;
}
body.compact { padding: 6px 12px; }
.compact .text { line-height: 1.35; }
.compact .rule { display: none; }
.compact .head {
    position: absolute; top: 0; left: 0; right: 0; padding: 6px 16px;
    background: ${theme.background}; border-bottom: 1px solid ${theme.border}; opacity: 0;
}
.compact:hover .head, .compact .head:focus-within { opacity: 1; }
`;

/** Picks the largest text size that shows the whole verse without scrolling, up to a size that suits the width */
const fitText = (pipWindow: Window) => {
    const { body } = pipWindow.document;
    const text = body.querySelector<HTMLElement>('.text');
    if (!text) return;
    const fitsDownTo = (from: number, to: number) => {
        for (let size = from; size >= to; size -= 0.5) {
            text.style.fontSize = `${size}px`;
            if (text.scrollHeight <= text.clientHeight) return true;
        }
        return false;
    };
    const largest = Math.round(Math.min(TEXT_MAX_SIZE, Math.max(TEXT_ROOMY_SIZE, pipWindow.innerWidth * 0.044)));
    // Measured without a scrollbar, which would narrow the lines
    text.style.overflowY = 'hidden';
    body.classList.remove('compact');
    if (fitsDownTo(largest, TEXT_ROOMY_SIZE)) return;
    body.classList.add('compact');
    if (fitsDownTo(largest, TEXT_MIN_SIZE)) return;
    text.style.fontSize = `${TEXT_SCROLL_SIZE}px`;
    text.style.overflowY = 'auto';
};

export const useSubtitleWindow = ({
    verse, title, translation, theme, isPlaying, autoOpen, onPlayPause, onStop, onSkip,
}: SubtitleWindowParams): SubtitleWindowState => {
    const { t } = useTranslation();
    const supported = !!getDocumentPip();
    const pipWindowRef = useRef<Window | null>(null);
    const [isOpen, setIsOpen] = useState(false);

    // Latest content and actions, so a window opened later (or by the browser on a tab switch) starts up to date
    // and its buttons always call the current functions
    const contentRef = useRef({ title, translation, theme, isPlaying, onPlayPause, onStop, onSkip, t });
    contentRef.current = { title, translation, theme, isPlaying, onPlayPause, onStop, onSkip, t };

    const renderControls = useCallback(() => {
        const doc = pipWindowRef.current?.document;
        if (!doc) return;
        const { isPlaying: playing, t: translate } = contentRef.current;
        const labels: Record<ControlKey, string> = {
            previous: translate('audioBar.previous'),
            playPause: translate(playing ? 'audioBar.pause' : 'audioBar.play'),
            next: translate('audioBar.next'),
            stop: translate('audioBar.stop'),
        };
        (Object.keys(labels) as ControlKey[]).forEach(key => {
            const button = doc.querySelector(`button.${key}`);
            if (!button) return;
            button.setAttribute('aria-label', labels[key]);
            button.setAttribute('title', labels[key]);
        });
        const playPause = doc.querySelector('button.playPause');
        if (playPause) playPause.innerHTML = playing ? ICONS.pause : ICONS.play;
    }, []);

    const buildControls = useCallback((doc: Document) => {
        const row = doc.querySelector('.controls');
        if (!row) return;
        const actions: [ControlKey, () => void][] = [
            ['previous', () => contentRef.current.onSkip('previous')],
            ['playPause', () => contentRef.current.onPlayPause()],
            ['next', () => contentRef.current.onSkip('next')],
            ['stop', () => contentRef.current.onStop()],
        ];
        actions.forEach(([key, action]) => {
            // Stop sits a little apart from the transport buttons, as in the audio bar
            if (key === 'stop') row.appendChild(doc.createElement('span')).className = 'gap';
            const button = doc.createElement('button');
            button.type = 'button';
            button.className = key;
            if (key !== 'playPause') button.innerHTML = ICONS[key];
            button.addEventListener('click', action);
            row.appendChild(button);
        });
    }, []);

    const render = useCallback(() => {
        const pipWindow = pipWindowRef.current;
        if (!pipWindow) return;
        const doc = pipWindow.document;
        const { title: currentTitle, translation: currentTranslation } = contentRef.current;
        doc.title = currentTitle;
        const titleEl = doc.querySelector('.title');
        const textEl = doc.querySelector('.text');
        if (titleEl) titleEl.textContent = currentTitle;
        if (textEl) {
            textEl.textContent = currentTranslation;
            textEl.scrollTop = 0;
        }
        fitText(pipWindow);
    }, []);

    const applyTheme = useCallback(() => {
        const style = pipWindowRef.current?.document.querySelector('style');
        if (style) style.textContent = buildCss(contentRef.current.theme);
    }, []);

    const open = useCallback(async () => {
        const pip = getDocumentPip();
        if (!pip) return;
        if (pipWindowRef.current) {
            pipWindowRef.current.focus();
            return;
        }
        try {
            const pipWindow = await pip.requestWindow({ width: WINDOW_WIDTH, height: WINDOW_HEIGHT });
            const doc = pipWindow.document;
            doc.documentElement.lang = document.documentElement.lang;
            doc.head.appendChild(doc.createElement('style'));
            doc.body.innerHTML = '<div class="head"><div class="title"></div><div class="controls" role="toolbar"></div></div>'
                + '<div class="rule"></div><div class="text"></div>';
            buildControls(doc);
            pipWindowRef.current = pipWindow;
            setIsOpen(true);
            pipWindow.addEventListener('pagehide', () => {
                if (pipWindowRef.current === pipWindow) pipWindowRef.current = null;
                setIsOpen(false);
            });
            pipWindow.addEventListener('resize', () => fitText(pipWindow));
            // The app's font arrives after the first render and changes the line breaks
            doc.fonts.addEventListener('loadingdone', () => fitText(pipWindow));
            applyTheme();
            render();
            renderControls();
        } catch {
            // Refused (no user gesture, or another PiP window): the button stays available
        }
    }, [applyTheme, render, renderControls, buildControls]);

    const close = useCallback(() => {
        pipWindowRef.current?.close();
        pipWindowRef.current = null;
        setIsOpen(false);
    }, []);

    const toggle = useCallback(() => {
        if (pipWindowRef.current) close();
        else void open();
    }, [open, close]);

    useEffect(() => { render(); }, [title, translation, render]);
    useEffect(() => { applyTheme(); }, [theme, applyTheme]);
    useEffect(() => { renderControls(); }, [isPlaying, t, renderControls]);

    // Chrome (134+, desktop) can open the window by itself when the user switches tabs while audio plays. Whether
    // it does is Chrome's call: audible playback in the top frame, the site's "Automatic picture-in-picture"
    // setting, and media engagement until the user allows the site. The handler is only offered while playing,
    // and not at all when the user turned the setting off (the manual button still opens the window).
    const hasVerse = !!verse;
    useEffect(() => {
        const session = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined;
        if (!supported || !autoOpen || !isPlaying || !session) return;
        try {
            session.setActionHandler('enterpictureinpicture' as MediaSessionAction, () => { void open(); });
        } catch {
            return; // This browser has no automatic PiP
        }
        return () => {
            try { session.setActionHandler('enterpictureinpicture' as MediaSessionAction, null); } catch { }
        };
    }, [supported, autoOpen, isPlaying, open]);

    // Audio stopped: nothing left to subtitle
    useEffect(() => {
        if (!hasVerse) close();
    }, [hasVerse, close]);

    useEffect(() => () => { pipWindowRef.current?.close(); }, []);

    return { supported, isOpen, toggle };
};
