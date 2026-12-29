import { Platform } from 'react-native';

// Assets of the newest GitHub release (scripts/release_desktop.sh)
const DOWNLOADS = 'https://github.com/samilarinc/Kuran360/releases/latest/download';

export const DESKTOP_DOWNLOADS = [
    { id: 'windows', url: `${DOWNLOADS}/Kuran360-Setup.exe` },
    { id: 'deb', url: `${DOWNLOADS}/Kuran360.deb` },
    { id: 'appImage', url: `${DOWNLOADS}/Kuran360.AppImage` },
] as const;

/** public/install.sh */
export const LINUX_INSTALL_COMMAND = 'curl -fsSL https://kuran360.com/install.sh | bash';

/** Not in the desktop app itself, nor in the iOS app: Apple rejects apps that point to other platforms' versions */
export const offersDesktopApp = (os: string, userAgent: string) => os !== 'ios' && !/Electron/i.test(userAgent);

export const OFFERS_DESKTOP_APP = offersDesktopApp(Platform.OS, (typeof navigator !== 'undefined' && navigator.userAgent) || '');
