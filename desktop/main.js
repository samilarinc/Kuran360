const { app, BrowserWindow, ipcMain, Menu, screen, session, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { startAlerts } = require('./alerts');
const { startsHidden } = require('./autostart');
const { signInInBrowser } = require('./signIn');
const { keepInTray, show } = require('./tray');
const { startUpdates } = require('./updates');

// The site is the app: this shell gives kuran360.com its own window, so every web deploy updates it too
const HOME = (!app.isPackaged && process.env.KURAN360_URL) || 'https://kuran360.com';
const ORIGIN = new URL(HOME).origin;

const PERMISSIONS = new Set([
    'media', 'geolocation', 'notifications', 'fullscreen', 'clipboard-sanitized-write', 'screen-wake-lock', 'persistent-storage',
]);

const turkish = () => app.getLocale().startsWith('tr');
const statePath = () => path.join(app.getPath('userData'), 'window.json');

let mainWindow = null;

const parse = (url) => { try { return new URL(url); } catch { return null; } };
const isOwn = (url) => parse(url)?.origin === ORIGIN;
/** The site itself, not something embedded in it */
const isOwnFrame = (frame) => Boolean(frame) && !frame.parent && isOwn(frame.url);
/** The window name preload.js opens the subtitles with */
const SUBTITLES = 'kuran360-subtitles';

/** Only web and mail links leave the app: another scheme could start a program on the computer */
const openOutside = (url) => {
    if (['https:', 'http:', 'mailto:'].includes(parse(url)?.protocol)) void shell.openExternal(url);
};

const readState = () => {
    try {
        const state = JSON.parse(fs.readFileSync(statePath(), 'utf8'));
        const { x, y, width, height } = state.bounds;
        // The screen it was on may be gone
        const visible = screen.getAllDisplays().some(({ workArea: area }) =>
            x < area.x + area.width - 100 && x + width > area.x + 100 && y >= area.y - 10 && y < area.y + area.height - 100);
        return visible ? state : { bounds: { width, height }, maximized: state.maximized };
    } catch {
        return { bounds: { width: 1200, height: 850 }, maximized: false };
    }
};

const saveState = (window) => {
    try {
        fs.writeFileSync(statePath(), JSON.stringify({ bounds: window.getNormalBounds(), maximized: window.isMaximized() }));
    } catch (error) {
        console.warn('Could not save the window position:', error);
    }
};

const WINDOW = { minWidth: 360, minHeight: 500, autoHideMenuBar: true, icon: path.join(__dirname, 'icon.png') };

const createMainWindow = () => {
    const state = readState();
    mainWindow = new BrowserWindow({ ...WINDOW, ...state.bounds, title: 'Kuran360', show: false, webPreferences: { preload: path.join(__dirname, 'preload.js') } });
    // Maximizing shows a window, which has to wait when the app starts in the tray
    if (state.maximized) mainWindow.once('show', () => mainWindow.maximize());
    mainWindow.on('close', () => saveState(mainWindow));
    // The sound comes from this window, so nothing the others show outlives it
    mainWindow.on('closed', () => app.quit());
    // The mouse's back and forward buttons (Windows)
    mainWindow.on('app-command', (event, command) => {
        const history = mainWindow.webContents.navigationHistory;
        if (command === 'browser-backward') history.goBack();
        if (command === 'browser-forward') history.goForward();
    });
    void mainWindow.loadURL(HOME).catch(() => { /* did-fail-load shows the offline page */ });
};

const contextMenu = (contents, { selectionText, isEditable, editFlags }) => {
    const labels = turkish() ? { cut: 'Kes', copy: 'Kopyala', paste: 'Yapıştır' } : { cut: 'Cut', copy: 'Copy', paste: 'Paste' };
    const items = [
        ...(isEditable ? [{ label: labels.cut, role: 'cut', enabled: editFlags.canCut }] : []),
        ...(isEditable || selectionText.trim() ? [{ label: labels.copy, role: 'copy', enabled: editFlags.canCopy }] : []),
        ...(isEditable ? [{ label: labels.paste, role: 'paste', enabled: editFlags.canPaste }] : []),
    ];
    if (items.length) Menu.buildFromTemplate(items).popup({ window: BrowserWindow.fromWebContents(contents) });
};

/** The menu bar stays hidden; it is there for the keyboard shortcuts */
const setShortcuts = () => {
    const go = (direction) => (item, window) => window?.webContents.navigationHistory[direction]();
    Menu.setApplicationMenu(Menu.buildFromTemplate([{
        label: 'Kuran360',
        submenu: [
            { role: 'reload' }, { role: 'forceReload' }, { role: 'zoomIn' }, { role: 'zoomIn', accelerator: 'CommandOrControl+=' },
            { role: 'zoomOut' }, { role: 'resetZoom' }, { role: 'togglefullscreen' },
            { label: 'Back', accelerator: 'Alt+Left', click: go('goBack') },
            { label: 'Forward', accelerator: 'Alt+Right', click: go('goForward') },
            { role: 'close' }, { role: 'quit' },
        ],
    }]));
};

app.on('web-contents-created', (event, contents) => {
    contents.setWindowOpenHandler(({ url, frameName }) => {
        if (frameName === SUBTITLES && isOwn(contents.getURL())) {
            return { action: 'allow', overrideBrowserWindowOptions: { ...WINDOW, minWidth: 220, minHeight: 90, alwaysOnTop: true } };
        }
        if (isOwn(url) || url.startsWith(`blob:${ORIGIN}/`)) return { action: 'allow', overrideBrowserWindowOptions: WINDOW };
        openOutside(url);
        return { action: 'deny' };
    });

    contents.on('did-create-window', (window) => window.setMenuBarVisibility(false));

    const keepInside = (details) => {
        if (!details.isMainFrame || isOwn(details.url)) return;
        details.preventDefault();
        openOutside(details.url);
    };
    contents.on('will-navigate', keepInside);
    contents.on('will-redirect', keepInside);

    contents.on('did-fail-load', (event, code, description, url, isMainFrame) => {
        // -3: the load was replaced by another one, not an error
        if (!isMainFrame || code === -3 || !isOwn(url)) return;
        void contents.loadFile(path.join(__dirname, 'offline.html'), { query: { lang: turkish() ? 'tr' : 'en', url } });
    });

    contents.on('context-menu', (event, params) => contextMenu(contents, params));
});

if (!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.setAppUserModelId('com.kuran360.desktop');

    app.on('second-instance', () => {
        if (mainWindow) show(mainWindow);
    });
    app.on('window-all-closed', () => app.quit());

    void app.whenReady().then(() => {
        session.defaultSession.setPermissionRequestHandler((contents, permission, done, details) => {
            const camera = permission === 'media' && details.mediaTypes?.includes('video');
            // Embedded videos ask for full screen from their own frame, so there the page around them counts
            const asker = permission === 'fullscreen' ? contents.getURL() : details.requestingUrl;
            done(PERMISSIONS.has(permission) && !camera && isOwn(asker));
        });
        session.defaultSession.setPermissionCheckHandler((contents, permission, origin, details) =>
            PERMISSIONS.has(permission) && details.mediaType !== 'video' && isOwn(origin));
        ipcMain.handle('sign-in', async ({ senderFrame }) => {
            if (!isOwnFrame(senderFrame)) throw new Error('Not allowed');
            const tokens = await signInInBrowser(ORIGIN);
            if (tokens && mainWindow) show(mainWindow);
            return tokens;
        });
        setShortcuts();
        createMainWindow();
        const inTray = keepInTray(mainWindow, turkish(), isOwnFrame);
        if (!inTray || !startsHidden()) mainWindow.once('ready-to-show', () => mainWindow.show());
        startAlerts(mainWindow, isOwnFrame, () => {
            show(mainWindow);
            mainWindow.webContents.send('tray', 'prayer');
        });
        startUpdates(mainWindow, turkish());
    });
}
