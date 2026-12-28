const { app, ipcMain, Menu, nativeImage, Notification, Tray } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { opensAtLogin, setOpensAtLogin } = require('./autostart');

// Kept here: a collected Tray disappears from the panel
let tray = null;
let quitting = false;
app.on('before-quit', () => { quitting = true; });

const show = (window) => {
    if (window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
};

/** Says once, on the first close, that the app is still there */
const tellOnce = (turkish) => {
    const told = path.join(app.getPath('userData'), 'tray-told');
    if (fs.existsSync(told) || !Notification.isSupported()) return;
    new Notification({
        title: 'Kuran360',
        body: turkish ? 'Arka planda çalışmaya devam ediyor.' : 'Still running in the background.',
        icon: path.join(__dirname, 'icon.png'),
    }).show();
    try { fs.writeFileSync(told, ''); } catch (error) { console.warn('Could not save the tray notice:', error); }
};

/** The site's own part of the menu (src/components/DesktopTray): what it sends is only ever shown as text */
const readItems = (items) => (Array.isArray(items) ? items : []).slice(0, 8)
    .filter((item) => typeof item?.id === 'string' && typeof item.label === 'string')
    .map(({ id, label, opens }) => ({ id, label: label.slice(0, 80).replaceAll('&', '&&'), opens: opens === true }));

/** Closing the window only hides it, so a recitation goes on; the tray icon or starting the app again brings it back */
const keepInTray = (window, systemTurkish, isOwnFrame) => {
    let turkish = systemTurkish;
    try {
        tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 32, height: 32, quality: 'best' }));
    } catch (error) {
        console.warn('No tray icon:', error);
        return false;
    }
    let items = [];
    const build = () => tray.setContextMenu(Menu.buildFromTemplate([
        { label: turkish ? "Kuran360'ı Aç" : 'Open Kuran360', click: () => show(window) },
        { type: 'separator' },
        ...items.map(({ id, label, opens }) => ({
            label,
            click: () => {
                if (opens) show(window);
                if (!window.isDestroyed()) window.webContents.send('tray', id);
            },
        })),
        ...(items.length ? [{ type: 'separator' }] : []),
        ...(app.isPackaged ? [{
            label: turkish ? 'Bilgisayarla Başlat' : 'Start With Computer',
            type: 'checkbox',
            checked: opensAtLogin(),
            click: ({ checked }) => { setOpensAtLogin(checked); build(); },
        }] : []),
        { label: turkish ? 'Çık' : 'Quit', click: () => app.quit() },
    ]));
    build();
    tray.setToolTip('Kuran360');
    tray.on('click', () => show(window));

    ipcMain.on('tray', ({ senderFrame }, sent, language) => {
        if (!isOwnFrame(senderFrame)) return;
        items = readItems(sent);
        // The language picked in the app, which can differ from the computer's
        if (typeof language === 'string') turkish = language.startsWith('tr');
        build();
    });
    // Another page load: nothing answers the old items until the site is up again
    window.webContents.on('did-navigate', () => { items = []; build(); });
    window.on('close', (event) => {
        if (quitting) return;
        event.preventDefault();
        window.hide();
        tellOnce(turkish);
    });
    return true;
};

module.exports = { keepInTray, show };
