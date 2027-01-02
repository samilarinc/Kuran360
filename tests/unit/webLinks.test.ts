export { };

let mockOS = 'web';
const mockSetString = jest.fn();
jest.mock('react-native', () => ({ Platform: { get OS() { return mockOS; } }, Clipboard: { setString: mockSetString } }));

const g = globalThis as any;
const load = () => require('@/navigation/webLinks') as typeof import('@/navigation/webLinks');

const camel = (name: string) => name.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase());
/** Just enough of an element for the selectors the module asks about */
const element = (dataset: Record<string, string> = {}, { tag = 'div', parent = null as any, press = () => { } } = {}) => {
    const self: any = {
        dataset,
        matches: (selectors: string) => selectors.split(',').some(selector => {
            const data = selector.match(/^\[data-([\w-]+)\]$/)?.[1];
            if (data) return camel(data) in dataset;
            if (selector === '[contenteditable="true"]') return dataset.editable === 'true';
            return selector === tag;
        }),
        closest: (selectors: string): any => (self.matches(selectors) ? self : parent?.closest(selectors) ?? null),
        dispatchEvent: jest.fn(() => press()),
    };
    return self;
};

let listeners: Record<string, (event: any) => void>;
let win: any;
let selection: { isCollapsed: boolean; toString: () => string } | null;
let finePointer: boolean;

beforeEach(() => {
    jest.resetModules();
    jest.useFakeTimers();
    mockOS = 'web';
    listeners = {};
    selection = null;
    finePointer = true;
    g.document = {
        addEventListener: (type: string, listener: (event: any) => void) => { listeners[type] = listener; },
        removeEventListener: (type: string, listener: (event: any) => void) => {
            if (listeners[type] === listener) delete listeners[type];
        },
    };
    win = {
        location: { origin: 'https://example.test' },
        open: jest.fn(),
        navigator: { clipboard: { writeText: jest.fn(async () => { }) } },
        matchMedia: () => ({ matches: finePointer }),
        getSelection: () => selection,
    };
    g.window = win;
    g.MouseEvent = class { constructor(public type: string) { } };
});

afterEach(() => {
    jest.useRealTimers();
    delete g.document;
    delete g.window;
    delete g.MouseEvent;
});

const click = (target: any, changes: object = {}) => ({
    target, button: 0, ctrlKey: false, metaKey: false, preventDefault: jest.fn(), ...changes,
});

/** A screen link whose press navigates to `url`; `opened` tells whether the app itself then changed screen */
const screenLink = (links: ReturnType<typeof load>, url: string | null, dataset: Record<string, string> = { screenLink: 'true' }) => {
    const opened = jest.fn();
    const press = () => {
        if (!links.takeOverNavigation(url, true)) opened();
    };
    return { link: element(dataset, { press }), press, opened };
};

describe('navigation', () => {
    it('goes on as usual without a special click', () => {
        const links = load();
        expect(links.takeOverNavigation('/about', true)).toBe(false);
        expect(links.isNavigationTakenOver()).toBe(false);
        expect(win.open).not.toHaveBeenCalled();
    });

    it('only records the first address while it is captured', () => {
        const links = load();
        const url = links.captureNavigation(() => {
            expect(links.isCapturingNavigation()).toBe(true);
            expect(links.takeOverNavigation('/first', true)).toBe(true);
            expect(links.takeOverNavigation('/second', true)).toBe(true);
        });
        expect(url).toBe('/first');
        expect(links.isCapturingNavigation()).toBe(false);
        expect(links.captureNavigation(() => { })).toBeNull();
        expect(win.open).not.toHaveBeenCalled();
    });

    it('works again after a captured press throws', () => {
        const links = load();
        expect(() => links.captureNavigation(() => { throw new Error('broken'); })).toThrow('broken');
        expect(links.takeOverNavigation('/about', true)).toBe(false);
    });
});

describe('new tab clicks', () => {
    it.each([['Ctrl', { ctrlKey: true }], ['Cmd', { metaKey: true }]])('a %s click opens the screen in a new tab, once', (_key, keys) => {
        const links = load();
        links.listenForWebLinkClicks();
        const { link, press, opened } = screenLink(links, '/about');
        listeners.click(click(link, keys));
        press();
        expect(win.open).toHaveBeenCalledWith('/about', '_blank', 'noopener');
        expect(opened).not.toHaveBeenCalled();
        press();
        expect(opened).toHaveBeenCalledTimes(1);
    });

    it('stays in the tab for a plain click or a modified click outside a screen link', () => {
        const links = load();
        links.listenForWebLinkClicks();
        listeners.click(click(element({ screenLink: 'true' })));
        listeners.click(click(element(), { ctrlKey: true }));
        expect(links.takeOverNavigation('/about', true)).toBe(false);
    });

    it('does not open a tab for a navigation that comes later', () => {
        const links = load();
        links.listenForWebLinkClicks();
        listeners.click(click(element({ screenLink: 'true' }), { ctrlKey: true }));
        jest.runAllTimers();
        expect(links.takeOverNavigation('/about', true)).toBe(false);
    });

    it('leaves address replacements and screens without an address to the app', () => {
        const links = load();
        links.listenForWebLinkClicks();
        listeners.click(click(element({ screenLink: 'true' }), { ctrlKey: true }));
        expect(links.takeOverNavigation('/about', false)).toBe(false);
        expect(links.takeOverNavigation(null, true)).toBe(false);
        expect(win.open).not.toHaveBeenCalled();
    });

    it('a middle click on a screen link opens it in a new tab', () => {
        const links = load();
        links.listenForWebLinkClicks();
        const { link, opened } = screenLink(links, '/qibla');
        const event = click(element({}, { parent: link }), { button: 1 });
        listeners.auxclick(event);
        expect(win.open).toHaveBeenCalledWith('/qibla', '_blank', 'noopener');
        expect(opened).not.toHaveBeenCalled();
        expect(event.preventDefault).toHaveBeenCalled();
    });

    it('a middle click on a link to another site opens it without pressing it', () => {
        const links = load();
        links.listenForWebLinkClicks();
        const link = element({ externalUrl: 'https://other.test/' });
        listeners.auxclick(click(link, { button: 1 }));
        expect(win.open).toHaveBeenCalledWith('https://other.test/', '_blank', 'noopener');
        expect(link.dispatchEvent).not.toHaveBeenCalled();
    });

    it('a middle click leaves other buttons alone', () => {
        const links = load();
        links.listenForWebLinkClicks();
        const playButton = element();
        const event = click(playButton, { button: 1 });
        listeners.auxclick(event);
        listeners.auxclick(click(element({ screenLink: 'true' }), { button: 2 }));
        expect(playButton.dispatchEvent).not.toHaveBeenCalled();
        expect(event.preventDefault).not.toHaveBeenCalled();
        expect(win.open).not.toHaveBeenCalled();
    });

    it('stops autoscroll only for a middle press on a link', () => {
        load().listenForWebLinkClicks();
        const prevented = (target: any, button: number) => {
            const event = click(target, { button });
            listeners.mousedown(event);
            return event.preventDefault.mock.calls.length > 0;
        };
        expect(prevented(element({ screenLink: 'true' }), 1)).toBe(true);
        expect(prevented(element({ externalUrl: 'https://other.test/' }), 1)).toBe(true);
        expect(prevented(element(), 1)).toBe(false);
        expect(prevented(element({ screenLink: 'true' }), 0)).toBe(false);
    });
});

describe('right click menu', () => {
    const rightClick = (target: any, changes: object = {}) => click(target, { button: 2, clientX: 10, clientY: 20, ...changes });
    const openMenu = () => {
        const links = load();
        const menu = jest.fn();
        const unlisten = links.onLinkMenu(menu);
        links.listenForWebLinkClicks();
        return { links, menu, unlisten };
    };

    it('offers the address of a screen link without going there', () => {
        const { links, menu } = openMenu();
        const { link, opened } = screenLink(links, '/duas');
        const event = rightClick(link);
        listeners.contextmenu(event);
        expect(menu).toHaveBeenCalledWith({ x: 10, y: 20, url: '/duas', action: null });
        expect(event.preventDefault).toHaveBeenCalled();
        expect(opened).not.toHaveBeenCalled();
        expect(win.open).not.toHaveBeenCalled();
    });

    it('offers the action of a card, with or without an address', () => {
        const { links, menu } = openMenu();
        const pinned = screenLink(links, '/kaza', (links.linkMenuProps('pin:kaza') as any).dataSet);
        listeners.contextmenu(rightClick(pinned.link));
        expect(menu).toHaveBeenLastCalledWith(expect.objectContaining({ url: '/kaza', action: 'pin:kaza' }));
        const card = element((links.linkMenuProps('hide:dailySiyer', false) as any).dataSet);
        listeners.contextmenu(rightClick(card));
        expect(menu).toHaveBeenLastCalledWith(expect.objectContaining({ url: null, action: 'hide:dailySiyer' }));
        expect(card.dispatchEvent).not.toHaveBeenCalled();
    });

    it('offers the address of another site', () => {
        const { links, menu } = openMenu();
        listeners.contextmenu(rightClick(element((links.externalLinkProps('https://other.test/') as any).dataSet)));
        expect(menu).toHaveBeenCalledWith({ x: 10, y: 20, url: 'https://other.test/', action: null });
    });

    it('keeps the browser menu where there is nothing to offer', () => {
        const { links, menu } = openMenu();
        for (const target of [element(), screenLink(links, null).link]) {
            const event = rightClick(target);
            listeners.contextmenu(event);
            expect(event.preventDefault).not.toHaveBeenCalled();
        }
        expect(menu).not.toHaveBeenCalled();
    });

    it('lets a menu that already took the click win', () => {
        const { links, menu } = openMenu();
        listeners.contextmenu(rightClick(screenLink(links, '/duas').link, { defaultPrevented: true }));
        expect(menu).not.toHaveBeenCalled();
    });

    it('keeps the browser menu once the app menu is gone', () => {
        const { links, menu, unlisten } = openMenu();
        const next = jest.fn();
        links.onLinkMenu(next);
        // The old host unmounting must not remove the new one
        unlisten();
        listeners.contextmenu(rightClick(screenLink(links, '/duas').link));
        expect(next).toHaveBeenCalled();
        links.onLinkMenu(menu)();
        const event = rightClick(screenLink(links, '/duas').link);
        listeners.contextmenu(event);
        expect(event.preventDefault).not.toHaveBeenCalled();
        expect(menu).not.toHaveBeenCalled();
    });

    it('stops listening when cleaned up', () => {
        const stop = load().listenForWebLinkClicks();
        stop();
        expect(listeners).toEqual({});
    });
});

describe('where the browser keeps its own menu', () => {
    const plain = () => ({ target: element() });

    it('not on an ordinary element with a mouse', () => {
        expect(load().keepNativeContextMenu(plain())).toBe(false);
        selection = { isCollapsed: false, toString: () => '  ' };
        expect(load().keepNativeContextMenu(plain())).toBe(false);
    });

    it('on touch', () => {
        const { keepNativeContextMenu } = load();
        expect(keepNativeContextMenu({ ...plain(), pointerType: 'touch' })).toBe(true);
        expect(keepNativeContextMenu({ ...plain(), sourceCapabilities: { firesTouchEvents: true } })).toBe(true);
        finePointer = false;
        expect(keepNativeContextMenu(plain())).toBe(true);
    });

    it.each(['input', 'textarea', 'select'])('in a %s', tag => {
        expect(load().keepNativeContextMenu({ target: element({}, { tag }) })).toBe(true);
    });

    it('in editable text and on selected text', () => {
        const { keepNativeContextMenu } = load();
        expect(keepNativeContextMenu({ target: element({}, { parent: element({ editable: 'true' }) }) })).toBe(true);
        selection = { isCollapsed: false, toString: () => 'metin' };
        expect(keepNativeContextMenu(plain())).toBe(true);
    });
});

describe('addresses', () => {
    it('are completed with the site, unless already complete', () => {
        const { absoluteUrl } = load();
        expect(absoluteUrl('/about')).toBe('https://example.test/about');
        expect(absoluteUrl('https://other.test/a')).toBe('https://other.test/a');
    });

    it('can be copied, and a refused clipboard is not an error', async () => {
        const { copyToClipboard } = load();
        win.navigator.clipboard.writeText.mockRejectedValueOnce(new Error('denied'));
        copyToClipboard('https://example.test/about');
        await Promise.resolve();
        expect(win.navigator.clipboard.writeText).toHaveBeenCalledWith('https://example.test/about');
    });
});

describe('on the phone', () => {
    it('marks nothing and listens to nothing', () => {
        mockOS = 'android';
        const links = load();
        expect(links.screenLinkProps).toEqual({});
        expect(links.linkMenuProps('pin:kaza')).toEqual({});
        expect(links.externalLinkProps('https://other.test/')).toEqual({});
        links.listenForWebLinkClicks()();
        expect(listeners).toEqual({});
    });

    it('copies with the phone\'s clipboard', () => {
        mockOS = 'android';
        load().copyToClipboard('https://example.test/about');
        expect(mockSetString).toHaveBeenCalledWith('https://example.test/about');
        expect(win.navigator.clipboard.writeText).not.toHaveBeenCalled();
    });
});
