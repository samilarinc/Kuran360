const { contextBridge, ipcRenderer } = require('electron');

/** Returns the function that stops listening */
const on = (channel) => (listener) => {
    const listen = (event, value) => listener(value);
    ipcRenderer.on(channel, listen);
    return () => { ipcRenderer.off(channel, listen); };
};

// src/services/desktopBridge.ts
contextBridge.exposeInMainWorld('kuran360Desktop', {
    signIn: () => ipcRenderer.invoke('sign-in'),
    setTray: (items, language) => ipcRenderer.send('tray', items, language),
    onTray: on('tray'),
    setAlerts: (alerts) => ipcRenderer.send('alerts', alerts),
    onAlertSound: on('alert-sound'),
});

// Electron offers Document Picture-in-Picture but never shows its window. The site's subtitle window gets a plain
// small window instead, which main.js keeps on top of the others.
if (!window.opener) {
    contextBridge.executeInMainWorld({
        func: () => {
            const requestWindow = async ({ width = 440, height = 170 } = {}) => {
                const opened = window.open('', 'kuran360-subtitles', `popup,width=${width},height=${height}`);
                if (!opened) throw new Error('The subtitle window could not be opened');
                return opened;
            };
            Object.defineProperty(window, 'documentPictureInPicture', { value: { requestWindow, window: null }, configurable: true });
        },
    });
}
