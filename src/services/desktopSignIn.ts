import { Platform } from 'react-native';
import { initializeApp } from 'firebase/app';
import { Auth, getAuth, GoogleAuthProvider, inMemoryPersistence, OAuthCredential, setPersistence, signInWithPopup } from 'firebase/auth';
import { auth } from '@/services/firebase';

/**
 * Google sign-in of the desktop app (desktop/main.js). The app opens /masaustu-giris in the reader's own browser,
 * where their Google accounts already are, and listens on this computer for the answer. The page posts Google's
 * tokens there; they never appear in an address.
 */

export interface DesktopTrayItem {
    id: string;
    label: string;
    /** Brings the window up before the click is answered */
    opens: boolean;
}

/** What desktop/preload.js offers; the tray is there from 1.0.2 on */
interface DesktopBridge {
    /** Null when the sign-in was given up or timed out */
    signIn: () => Promise<{ idToken: string; accessToken: string } | null>;
    setTray?: (items: DesktopTrayItem[], language: string) => void;
    onTray?: (listener: (id: string) => void) => () => void;
}

export const desktopBridge = (): DesktopBridge | undefined =>
    Platform.OS === 'web' && typeof window !== 'undefined' ? (window as any).kuran360Desktop : undefined;

export const desktopGoogleCredential = async (bridge: DesktopBridge): Promise<OAuthCredential | null> => {
    const tokens = await bridge.signIn();
    return tokens && GoogleAuthProvider.credential(tokens.idToken, tokens.accessToken);
};

export interface DesktopRequest {
    port: number;
    state: string;
}

/** The waiting app's port and its one-time code, from "#port=…&state=…" */
export const parseDesktopRequest = (hash: string): DesktopRequest | null => {
    const params = new URLSearchParams(hash.replace(/^#/, ''));
    const port = Number(params.get('port'));
    const state = params.get('state') ?? '';
    return Number.isInteger(port) && port >= 1024 && port <= 65535 && /^[0-9a-f]{64}$/.test(state) ? { port, state } : null;
};

// Apart from the site's own Firebase app, so the account open on the site in this browser stays as it is. Kept for
// another try: what the popup needs is loaded by then, and the browser no longer blocks it as late.
let ownAuth: Auth | null = null;
const getOwnAuth = (): Auth => {
    if (!ownAuth) {
        ownAuth = getAuth(initializeApp(auth.app.options, 'desktop-sign-in'));
        void setPersistence(ownAuth, inMemoryPersistence);
    }
    return ownAuth;
};

/** Signs in with a popup and hands the result to the app; the page is left for the app's answer */
export const signInForDesktop = async ({ port, state }: DesktopRequest): Promise<void> => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const credential = GoogleAuthProvider.credentialFromResult(await signInWithPopup(getOwnAuth(), provider));
    if (!credential?.idToken) throw new Error('Google returned no identity token');

    // A form rather than fetch: browsers ask for permission before a site may fetch from this computer
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = `http://127.0.0.1:${port}/`;
    for (const [name, value] of Object.entries({ state, idToken: credential.idToken, accessToken: credential.accessToken ?? '' })) {
        const input = document.createElement('input');
        input.type = 'hidden';
        input.name = name;
        input.value = value;
        form.appendChild(input);
    }
    document.body.appendChild(form);
    form.submit();
};
