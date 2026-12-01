import { useCallback, useEffect, useRef, useState } from 'react';
import { TRANSLATION_FONT_FAMILY } from '@/constants/fonts';
import type { Theme } from '@/theme';
import type { SubtitleWindowParams, SubtitleWindowState } from './useSubtitleWindow';

/*
 * Subtitle window on the web: a small always-on-top Document Picture-in-Picture window that shows the
 * translation of the verse being recited, so it can be followed from another tab or app.
 * Only Chromium desktop browsers (Chrome/Edge 116+) have Document PiP; elsewhere the hook reports
 * unsupported and the translation goes to the browser's media controls instead (see audioPlayer.web.ts).
 */

const WINDOW_WIDTH = 440;
const WINDOW_HEIGHT = 170;

type DocumentPip = {
    requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>;
    window: Window | null;
};

const getDocumentPip = (): DocumentPip | undefined =>
    typeof window !== 'undefined' ? (window as any).documentPictureInPicture : undefined;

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
.title {
    font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase;
    color: ${theme.accent}; font-weight: 600; flex: none;
}
.rule { height: 1px; width: 36px; background: ${theme.accent}; margin: 6px 0 10px; flex: none; }
.text {
    flex: 1; overflow-y: auto; line-height: 1.45;
    font-size: clamp(15px, 4.4vw, 30px);
}
`;

export const useSubtitleWindow = ({ verse, title, translation, theme }: SubtitleWindowParams): SubtitleWindowState => {
    const supported = !!getDocumentPip();
    const pipWindowRef = useRef<Window | null>(null);
    const [isOpen, setIsOpen] = useState(false);

    // Latest content, so a window opened later (or by the browser on a tab switch) starts up to date
    const contentRef = useRef({ title, translation, theme });
    contentRef.current = { title, translation, theme };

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
            doc.body.innerHTML = '<div class="title"></div><div class="rule"></div><div class="text"></div>';
            pipWindowRef.current = pipWindow;
            setIsOpen(true);
            pipWindow.addEventListener('pagehide', () => {
                if (pipWindowRef.current === pipWindow) pipWindowRef.current = null;
                setIsOpen(false);
            });
            applyTheme();
            render();
        } catch {
            // Refused (no user gesture, or another PiP window): the button stays available
        }
    }, [applyTheme, render]);

    const close = useCallback(() => {
        pipWindowRef.current?.close();
        pipWindowRef.current = null;
        setIsOpen(false);
    }, []);

    const toggle = useCallback(() => {
        if (pipWindowRef.current) close();
        else open();
    }, [open, close]);

    useEffect(() => { render(); }, [title, translation, render]);
    useEffect(() => { applyTheme(); }, [theme, applyTheme]);

    // Chrome can open the window by itself when the user switches tabs while audio plays
    const hasVerse = !!verse;
    useEffect(() => {
        const session = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined;
        if (!supported || !hasVerse || !session) return;
        try {
            session.setActionHandler('enterpictureinpicture' as MediaSessionAction, () => { open(); });
        } catch {
            return; // This browser has no automatic PiP
        }
        return () => {
            try { session.setActionHandler('enterpictureinpicture' as MediaSessionAction, null); } catch { }
        };
    }, [supported, hasVerse, open]);

    // Audio stopped: nothing left to subtitle
    useEffect(() => {
        if (!hasVerse) close();
    }, [hasVerse, close]);

    useEffect(() => () => { pipWindowRef.current?.close(); }, []);

    return { supported, isOpen, toggle };
};
