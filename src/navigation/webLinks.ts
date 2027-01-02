import { Clipboard, Platform, type TextStyle } from 'react-native';

/**
 * Web only: makes the app's pressables behave a little like links. A middle click, or a click with Ctrl/Cmd held,
 * opens the screen a pressable leads to in a new tab, and a right click on one marked with `screenLinkProps` offers
 * to open or copy its address.
 * Pressables only call a function on press, so the address is found by replaying the click while navigation is
 * taken over: AppNavigator's navigateToRoute hands every route to takeOverNavigation first.
 */

const isWeb = Platform.OS === 'web';
const getDocument = (): any => (isWeb ? (globalThis as any).document : null);
const getWindow = (): any => (isWeb ? (globalThis as any).window : null);

/** 'newTab': the next navigation opens in a new tab. 'capture': navigation is only recorded, nothing opens. */
type ClickMode = 'none' | 'newTab' | 'capture';
let mode: ClickMode = 'none';
let capturedUrl: string | null = null;

/** True while a click is being replayed only to find out where it leads; navigation must then not happen at all */
export const isCapturingNavigation = () => mode === 'capture';

/** True while a click should open a new tab or only be recorded, so async navigations know to resolve synchronously */
export const isNavigationTakenOver = () => mode !== 'none';

/**
 * Called with every navigation before it happens. Returns true when it is taken over: recorded during a capture, or
 * opened in a new tab during a new-tab click. `url` is null for a screen without an address of its own.
 */
export const takeOverNavigation = (url: string | null, addToHistory: boolean): boolean => {
    if (mode === 'capture') {
        if (capturedUrl === null) capturedUrl = url;
        return true;
    }
    if (mode === 'newTab' && addToHistory && url) {
        mode = 'none';
        getWindow()?.open(url, '_blank', 'noopener');
        return true;
    }
    return false;
};

/** The address `navigate` would open, without opening it (null when it opens nothing that has one) */
export const captureNavigation = (navigate: () => void): string | null => {
    const previous = mode;
    mode = 'capture';
    capturedUrl = null;
    try {
        navigate();
    } finally {
        mode = previous;
    }
    return capturedUrl;
};

export const absoluteUrl = (url: string) => (/^https?:/.test(url) ? url : `${getWindow()?.location?.origin ?? ''}${url}`);

export const openInNewTab = (url: string) => {
    getWindow()?.open(url, '_blank', 'noopener');
};

/** Text inside a pressable can't be selected on the web unless it says so; a drag that selects doesn't press it */
export const webSelectable = (isWeb ? { userSelect: 'text' } : {}) as TextStyle;

export const copyToClipboard = (text: string) => {
    if (!isWeb) {
        // React Native's own, deprecated but in every installed build; another one would need a store release
        Clipboard.setString(text);
        return;
    }
    getWindow()?.navigator?.clipboard?.writeText(text).catch(() => { });
};

/**
 * Where the browser's own menu stays: in text fields and on selected text, so typing, copying and spelling keep
 * working there.
 */
export const keepNativeContextMenu = (event: any): boolean => {
    // A long press on a touch screen is how text gets selected there: leave it to the browser
    if (event?.pointerType === 'touch' || event?.sourceCapabilities?.firesTouchEvents) return true;
    if (!getWindow()?.matchMedia?.('(any-pointer: fine)').matches) return true;
    if (event?.target?.closest?.('input,textarea,select,[contenteditable="true"]')) return true;
    const selection = getWindow()?.getSelection?.();
    return !!selection && !selection.isCollapsed && !!selection.toString().trim();
};

const SCREEN_LINK = '[data-screen-link]';

// Only elements marked as screen links are replayed: a middle click on a play button must not press it
const screenLinkAt = (target: any) => target?.closest?.(SCREEN_LINK) ?? null;

/**
 * Spread on a pressable whose press only opens a screen (a menu tile, a list row): a right click on it then offers
 * to open that screen in a new tab or copy its address. Finding the address replays the press, so it must do
 * nothing else; buttons that play, toggle or open a sheet stay unmarked and keep the browser's menu.
 */
export const screenLinkProps: object = isWeb ? { dataSet: { screenLink: 'true' } } : {};

/** What else the right click menu offers on an element: pinning a tool to the shortcuts, or hiding a main menu card */
export type LinkMenuAction = `pin:${string}` | 'hide:dailySiyer' | 'hide:dailyHadith';

const MENU_TARGET = `${SCREEN_LINK},[data-menu-action],[data-external-url]`;

/** Like `screenLinkProps`, with an action of its own in the menu; `isLink` false leaves the address out */
export const linkMenuProps = (action: LinkMenuAction | null, isLink = true): object => (isWeb
    ? { dataSet: { ...(isLink && { screenLink: 'true' }), ...(action && { menuAction: action }) } }
    : {});

/** For a pressable that opens another site: its address goes in the menu without pressing it */
export const externalLinkProps = (url: string | null | undefined): object => (isWeb && url ? { dataSet: { externalUrl: url } } : {});

const externalUrlAt = (target: any): string | null => target?.closest?.('[data-external-url]')?.dataset.externalUrl ?? null;

const replayClick = (element: any) => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
};

export interface LinkMenuRequest {
    x: number;
    y: number;
    /** Null where the press does more than open a screen */
    url: string | null;
    action: LinkMenuAction | null;
}

let linkMenuListener: ((request: LinkMenuRequest) => void) | null = null;

/** The one link menu host (WebLinkMenu) receives right clicks on pressables that lead to an address or have an action */
export const onLinkMenu = (listener: (request: LinkMenuRequest) => void) => {
    linkMenuListener = listener;
    return () => {
        if (linkMenuListener === listener) linkMenuListener = null;
    };
};

/** Installs the document listeners; returns their cleanup. Does nothing off the web. */
export const listenForWebLinkClicks = () => {
    const doc = getDocument();
    if (!doc) return () => { };

    const raiseNewTab = () => {
        mode = 'newTab';
        setTimeout(() => {
            if (mode === 'newTab') mode = 'none';
        }, 0);
    };
    const onClick = (event: any) => {
        if ((event.ctrlKey || event.metaKey) && event.button === 0 && screenLinkAt(event.target)) raiseNewTab();
    };
    // Pressables only answer the primary button, so a middle click on a screen link is replayed as a plain click
    const onAuxClick = (event: any) => {
        const externalUrl = event.button === 1 && externalUrlAt(event.target);
        if (externalUrl) {
            event.preventDefault();
            openInNewTab(externalUrl);
            return;
        }
        const element = event.button === 1 && screenLinkAt(event.target);
        if (!element) return;
        event.preventDefault();
        raiseNewTab();
        replayClick(element);
    };
    // Without this the browser starts autoscroll on a middle press
    const onMouseDown = (event: any) => {
        if (event.button === 1 && (screenLinkAt(event.target) || externalUrlAt(event.target))) event.preventDefault();
    };
    // Bubble phase: a verse's own menu (or any other handler) that already took the event wins
    const onContextMenu = (event: any) => {
        if (event.defaultPrevented || !linkMenuListener || keepNativeContextMenu(event)) return;
        const element = event.target?.closest?.(MENU_TARGET);
        if (!element) return;
        const url = element.matches(SCREEN_LINK) ? captureNavigation(() => replayClick(element)) : element.dataset.externalUrl ?? null;
        const action = (element.dataset.menuAction as LinkMenuAction | undefined) ?? null;
        if (!url && !action) return;
        event.preventDefault();
        linkMenuListener({ x: event.clientX, y: event.clientY, url, action });
    };

    doc.addEventListener('click', onClick, true);
    doc.addEventListener('auxclick', onAuxClick, true);
    doc.addEventListener('mousedown', onMouseDown, true);
    doc.addEventListener('contextmenu', onContextMenu);
    return () => {
        doc.removeEventListener('click', onClick, true);
        doc.removeEventListener('auxclick', onAuxClick, true);
        doc.removeEventListener('mousedown', onMouseDown, true);
        doc.removeEventListener('contextmenu', onContextMenu);
    };
};
