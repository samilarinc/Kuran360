const { app, ipcMain, Notification } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

/** Looked at this often rather than one long timer, which would stand still while the computer sleeps */
const CHECK = 5_000;
/** An alert found later than this (the computer was asleep) is left out */
const LATE = 5 * 60_000;
const MAX = 2000;

const file = () => path.join(app.getPath('userData'), 'alerts.json');

const readAlerts = (alerts) => (Array.isArray(alerts) ? alerts : []).slice(0, MAX)
    .filter((alert) => Number.isFinite(alert?.at) && typeof alert.title === 'string')
    .map(({ at, title, body, sound }) => ({ at, title: title.slice(0, 200), body: String(body ?? '').slice(0, 500), sound: String(sound ?? 'default') }));

/**
 * Shows the prayer alerts the site plans (src/services/desktopPrayerNotification.ts). They are kept on disk, so they
 * also come when the app started without internet; the user's own sounds are played by the site.
 */
const startAlerts = (window, isOwnFrame, open) => {
    let alerts = [];
    // Only what is ahead: one that has just passed may have been shown before a restart
    try { alerts = readAlerts(JSON.parse(fs.readFileSync(file(), 'utf8'))).filter(({ at }) => at > Date.now()); } catch { /* none kept yet */ }
    // Held until closed, or their click is lost
    const shown = new Set();

    const post = ({ title, body, sound }) => {
        const own = !['default', 'silent', 'vibrate'].includes(sound);
        const siteIsUp = !window.isDestroyed() && isOwnFrame(window.webContents.mainFrame);
        if (own && siteIsUp) window.webContents.send('alert-sound', sound);
        if (!Notification.isSupported()) return;
        const notification = new Notification({
            title, body, silent: sound !== 'default' && !(own && !siteIsUp), icon: path.join(__dirname, 'icon.png'),
        });
        shown.add(notification);
        notification.on('close', () => shown.delete(notification));
        notification.on('click', () => { shown.delete(notification); open(); });
        notification.show();
    };

    setInterval(() => {
        const now = Date.now();
        const due = alerts.filter(({ at }) => at <= now);
        if (!due.length) return;
        alerts = alerts.filter(({ at }) => at > now);
        due.filter(({ at }) => now - at < LATE).forEach(post);
    }, CHECK);

    ipcMain.on('alerts', ({ senderFrame }, sent) => {
        if (!isOwnFrame(senderFrame)) return;
        const now = Date.now();
        // A new plan starts from now: what has just come due and is not shown yet stays
        alerts = [...alerts.filter(({ at }) => at <= now), ...readAlerts(sent)];
        fs.writeFile(file(), JSON.stringify(alerts), (error) => { if (error) console.warn('Could not keep the alerts:', error); });
    });
};

module.exports = { startAlerts };
