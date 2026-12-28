import { Platform } from 'react-native';

// Assets of the newest GitHub release (scripts/release_desktop.sh)
const DOWNLOADS = 'https://github.com/samilarinc/Kuran360/releases/latest/download';

export interface DesktopDownload {
    id: 'windows' | 'deb' | 'appImage';
    url: string;
}

const WINDOWS: DesktopDownload[] = [{ id: 'windows', url: `${DOWNLOADS}/Kuran360-Setup.exe` }];
const LINUX: DesktopDownload[] = [
    { id: 'deb', url: `${DOWNLOADS}/Kuran360.deb` },
    { id: 'appImage', url: `${DOWNLOADS}/Kuran360.AppImage` },
];

/** The desktop app's installers for the computer of this browser; none on phones, on other systems and in the app itself */
export const desktopDownloads = (userAgent: string): DesktopDownload[] => {
    if (/Electron|Mobile|Android|CrOS/i.test(userAgent)) return [];
    if (/Windows/.test(userAgent)) return WINDOWS;
    // The builds are for x64 only
    if (/Linux.*(x86_64|amd64)/i.test(userAgent)) return LINUX;
    return [];
};

export const DESKTOP_DOWNLOADS = Platform.OS === 'web' && typeof navigator !== 'undefined' ? desktopDownloads(navigator.userAgent) : [];
