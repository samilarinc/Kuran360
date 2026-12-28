import { Platform } from 'react-native';

export interface DesktopTrayItem {
    id: string;
    label: string;
    /** Brings the window up before the click is answered */
    opens: boolean;
}

/** A prayer alert for the desktop app; `sound`: 'default', 'silent' or the name of one in "Seslerim" */
export interface DesktopAlert {
    at: number;
    title: string;
    body: string;
    sound: string;
}

/** What desktop/preload.js offers; the tray is there from 1.0.2 on, the alerts from 1.0.3 */
export interface DesktopBridge {
    /** Null when the sign-in was given up or timed out */
    signIn: () => Promise<{ idToken: string; accessToken: string } | null>;
    setTray?: (items: DesktopTrayItem[], language: string) => void;
    onTray?: (listener: (id: string) => void) => () => void;
    setAlerts?: (alerts: DesktopAlert[]) => void;
    /** One's own sound is due with an alert the app has just shown */
    onAlertSound?: (listener: (sound: string) => void) => () => void;
}

export const desktopBridge = (): DesktopBridge | undefined =>
    Platform.OS === 'web' && typeof window !== 'undefined' ? (window as any).kuran360Desktop : undefined;
