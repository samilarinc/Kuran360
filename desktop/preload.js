const { contextBridge, ipcRenderer } = require('electron');

// src/services/desktopSignIn.ts
contextBridge.exposeInMainWorld('kuran360Desktop', {
    signIn: () => ipcRenderer.invoke('sign-in'),
    setTray: (items, language) => ipcRenderer.send('tray', items, language),
    onTray: (listener) => {
        const listen = (event, id) => listener(id);
        ipcRenderer.on('tray', listen);
        return () => { ipcRenderer.off('tray', listen); };
    },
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
