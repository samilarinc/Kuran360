const { app, dialog, shell } = require('electron');
const fs = require('node:fs');
const { once } = require('node:events');
const path = require('node:path');

const HOUR = 60 * 60_000;
const DEB = 'https://github.com/samilarinc/Kuran360/releases/latest/download/Kuran360.deb';

// Written into the .deb by electron-builder
const isDeb = () => {
    try { return fs.readFileSync(path.join(process.resourcesPath, 'package-type'), 'utf8').trim() === 'deb'; } catch { return false; }
};

/** Fetches a newer version from the releases in the background and offers to restart into it; a .deb is only offered for download */
const startUpdates = (window, turkish) => {
    if (!app.isPackaged) return;
    const { autoUpdater } = require('electron-updater');
    const ask = async (message, action) => {
        if (window.isDestroyed()) return false;
        // In the tray: the question waits for the window
        if (!window.isVisible()) await once(window, 'show');
        const { response } = await dialog.showMessageBox(window, {
            type: 'info', title: 'Kuran360', message, buttons: [action, turkish ? 'Sonra' : 'Later'], defaultId: 0, cancelId: 1,
        });
        return response === 0;
    };
    const deb = isDeb();
    autoUpdater.autoDownload = !deb;
    autoUpdater.autoInstallOnAppQuit = !deb;
    autoUpdater.disableDifferentialDownload = true;
    autoUpdater.on('error', (error) => console.warn('Update failed:', error.message));
    if (deb) {
        autoUpdater.on('update-available', async ({ version }) => {
            const wanted = await ask(turkish ? `Kuran360 ${version} çıktı` : `Kuran360 ${version} is out`, turkish ? 'İndir' : 'Download');
            if (wanted) void shell.openExternal(DEB);
        });
    } else {
        autoUpdater.on('update-downloaded', async ({ version }) => {
            if (!await ask(turkish ? `Kuran360 ${version} hazır` : `Kuran360 ${version} is ready`, turkish ? 'Yeniden Başlat' : 'Restart')) return;
            // The new AppImage starts before this one has quit and would otherwise take itself for a second copy
            app.releaseSingleInstanceLock();
            autoUpdater.quitAndInstall(true, true);
        });
    }

    // The app can stay open for days in the tray, and a download breaks off when the network changes
    let found = false;
    let failures = 0;
    const check = async () => {
        let next = 12 * HOUR;
        try {
            const result = await autoUpdater.checkForUpdates();
            await result?.downloadPromise;
            found = Boolean(result?.isUpdateAvailable);
            failures = 0;
        } catch {
            // The error event has logged it
            next = Math.min(2 ** failures++ * 60_000, HOUR);
        }
        if (!found) setTimeout(check, next);
    };
    void check();
};

module.exports = { startUpdates };
