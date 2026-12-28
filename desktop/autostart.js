const { app } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

/** Starts the app in the tray, without its window */
const HIDDEN = '--hidden';

const LINUX = process.platform === 'linux';
const entry = () => path.join(app.getPath('appData'), 'autostart', 'kuran360-desktop.desktop');

const opensAtLogin = () => (LINUX ? fs.existsSync(entry()) : app.getLoginItemSettings({ args: [HIDDEN] }).openAtLogin);

const setOpensAtLogin = (on) => {
    if (!LINUX) {
        app.setLoginItemSettings({ openAtLogin: on, args: [HIDDEN] });
        return;
    }
    try {
        if (!on) {
            fs.rmSync(entry(), { force: true });
            return;
        }
        // An AppImage runs from a mount that is gone after it quits, so its own file is the one to start
        const command = (process.env.APPIMAGE || process.execPath).replace(/[\\"`$]/g, '\\$&').replaceAll('%', '%%');
        fs.mkdirSync(path.dirname(entry()), { recursive: true });
        fs.writeFileSync(entry(), `[Desktop Entry]\nType=Application\nName=Kuran360\nExec="${command}" ${HIDDEN}\nX-GNOME-Autostart-enabled=true\n`);
    } catch (error) {
        console.warn('Could not change the start with the computer:', error);
    }
};

const startsHidden = () => process.argv.includes(HIDDEN);

module.exports = { opensAtLogin, setOpensAtLogin, startsHidden };
