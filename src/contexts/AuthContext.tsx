import React, { createContext, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { auth, googleProvider } from '@/services/firebase';
import {
    User,
    signInWithPopup,
    signOut,
    onAuthStateChanged,
    GoogleAuthProvider,
    OAuthProvider,
    signInWithCredential,
    reauthenticateWithCredential,
    reauthenticateWithPopup,
    revokeAccessToken,
    deleteUser,
    updateProfile
} from 'firebase/auth';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { deleteUserData } from '@/services/account';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import * as AuthSession from 'expo-auth-session';
import { Platform } from 'react-native';
import { doc, getDoc, setDeletingAccount, setDoc } from '@/services/firestore';
import { db } from '@/services/firebase';
import { isOwnerUid } from '@/constants/admin';
import { watchRole } from '@/services/roles';
import { watchTestingTools } from '@/services/toolAccess';
import { claimDevice, flushBeforeSignOut, noteSignOutWipe } from '@/services/deviceAccount';
import { desktopBridge } from '@/services/desktopBridge';
import { desktopGoogleCredential } from '@/services/desktopSignIn';
import { HatimService } from '@/services/HatimService';
import { flushActivityLog } from '@/services/activityLog';
import { pushNewerTalks } from '@/services/talks';
import { exitViewAs, getViewAsTarget, restartApp, ViewAsTarget } from '@/services/viewAsMode';

WebBrowser.maybeCompleteAuthSession();

interface UserProfile {
    displayName: string;
    email: string;
    photoURL?: string;
    updatedAt: number;
}

type AuthContextType = {
    /** The signed-in user; while the admin views the app as someone else, that user (read-only, see viewAsMode.ts) */
    user: User | null;
    /** The account actually signed in, the admin while viewing as someone else */
    realUser: User | null;
    /** The user being viewed, or null */
    viewAs: ViewAsTarget | null;
    loading: boolean;
    signInWithGoogle: () => Promise<void>;
    /** Sign in with Apple, offered on iOS next to Google (App Store guideline 4.8) */
    signInWithApple: () => Promise<void>;
    appleSignInAvailable: boolean;
    googleSignInAvailable: boolean;
    /** Deletes the user's data and account; 'reauth' when Firebase wants a fresh sign-in first */
    deleteAccount: () => Promise<'deleted' | 'reauth' | 'cancelled'>;
    signOutUser: () => Promise<void>;
    updateDisplayName: (newDisplayName: string) => Promise<void>;
    userProfile: UserProfile | null;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/** Sends the talks and the activity counts to the account; false when they could not be, or not in time (offline) */
const pushTalksAndActivity = (uid: string): Promise<boolean> => Promise.race([
    Promise.all([pushNewerTalks(uid), flushActivityLog()]).then(() => true, () => false),
    new Promise<boolean>(resolve => setTimeout(() => resolve(false), 4000)),
]);

const UNNAMED_USER = 'İsimsiz Kullanıcı';

// A provider linked later (Google after Apple) brings its name only in providerData
const nameFromSignIn = (user: User): string =>
    user.displayName || user.providerData.find(p => p.displayName)?.displayName || '';

const fetchOrCreateUserProfile = async (user: User): Promise<UserProfile> => {
    try {
        const profileRef = doc(db, 'users', user.uid, 'profile', 'info');
        const profileDoc = await getDoc(profileRef);

        if (profileDoc.exists()) {
            const profile = profileDoc.data() as UserProfile;
            const publicProfileRef = doc(db, 'users', user.uid, 'profile', 'public');
            // The profile was saved before the account had a name
            const name = nameFromSignIn(user);
            if ((!profile.displayName || profile.displayName === UNNAMED_USER) && name && name !== UNNAMED_USER) {
                const named = { displayName: name, updatedAt: Date.now() };
                await setDoc(profileRef, named, { merge: true });
                await setDoc(publicProfileRef, { displayName: name }, { merge: true });
                return { ...profile, ...named };
            }
            const publicProfileDoc = await getDoc(publicProfileRef);
            if (!publicProfileDoc.exists()) {
                await setDoc(publicProfileRef, { displayName: profile.displayName });
            }
            return profile;
        }

        const initialProfile: UserProfile = {
            displayName: nameFromSignIn(user) || UNNAMED_USER,
            email: user.email || '',
            ...(user.photoURL ? { photoURL: user.photoURL } : {}),
            updatedAt: Date.now()
        };
        await setDoc(profileRef, initialProfile);
        const publicProfileRef = doc(db, 'users', user.uid, 'profile', 'public');
        await setDoc(publicProfileRef, { displayName: initialProfile.displayName });
        return initialProfile;
    } catch (error) {
        console.error('Error loading user profile:', error);
        return {
            displayName: nameFromSignIn(user) || UNNAMED_USER,
            email: user.email || '',
            ...(user.photoURL ? { photoURL: user.photoURL } : {}),
            updatedAt: Date.now()
        };
    }
};

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [realUser, setUser] = useState<User | null>(null);
    const [loading, setLoading] = useState(true);
    // This tab is signing out or deleting the account itself
    const endingSession = useRef(false);
    // Decided at app start; only the owner may use it, anyone else is sent back to their own app
    const savedTarget = getViewAsTarget();
    const viewAs = savedTarget && realUser && isOwnerUid(realUser.uid) ? savedTarget : null;
    useEffect(() => {
        if (savedTarget && !loading && !viewAs) void exitViewAs();
    }, [savedTarget, loading, viewAs]);
    // Stands in for the viewed user: screens only read uid and the profile fields from it
    const user = useMemo<User | null>(
        () => (viewAs ? ({ uid: viewAs.uid, displayName: viewAs.name, email: null, photoURL: null, isAnonymous: false, emailVerified: true, providerData: [], metadata: {} } as unknown as User) : realUser),
        [viewAs, realUser],
    );
    const uid = user?.uid ?? null;
    useEffect(() => watchRole(uid), [uid]);
    useEffect(() => watchTestingTools(), []);
    const queryClient = useQueryClient();
    const profileQueryKey = ['userProfile', user?.uid ?? null];

    const { data: userProfile = null } = useQuery({
        queryKey: profileQueryKey,
        queryFn: () => fetchOrCreateUserProfile(user as User),
        enabled: !!user?.uid,
    });

    const googleConfig = {
        webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
        iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
        androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
    };
    const iosReversedClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_REVERSED_CLIENT_ID;
    // Without a client ID for this platform useAuthRequest throws on render; hide the button instead of crashing
    const googleSignInAvailable = Platform.select({
        ios: !!googleConfig.iosClientId,
        android: !!googleConfig.androidClientId,
        default: true,
    });
    const config = {
        ...googleConfig,
        iosClientId: googleConfig.iosClientId || 'unconfigured',
        androidClientId: googleConfig.androidClientId || 'unconfigured',
        redirectUri: Platform.OS === 'ios' && iosReversedClientId
            ? `${iosReversedClientId}:/oauthredirect`
            : AuthSession.makeRedirectUri({
                scheme: 'com.kuran360',
                preferLocalhost: true,
            }),
    };
    const [appleSignInAvailable, setAppleSignInAvailable] = useState(false);
    useEffect(() => {
        if (Platform.OS === 'ios') AppleAuthentication.isAvailableAsync().then(setAppleSignInAvailable).catch(() => { });
    }, []);

    const [_request, response, promptAsync] = Google.useAuthRequest(config);

    useEffect(() => {
        let latest = 0;
        let signedIn = false;
        const unsub = onAuthStateChanged(auth, async (u) => {
            const turn = ++latest;
            if (u) {
                // Another account's copies on this device go before anything syncs them
                const own = await claimDevice(u.uid).catch(() => true);
                if (turn !== latest) return;
                if (!own) {
                    await restartApp();
                    return;
                }
            } else if (signedIn && Platform.OS === 'web' && !endingSession.current) {
                // Signed out in another tab: this one still holds the account's data in memory
                await restartApp();
                return;
            }
            signedIn = !!u;
            setUser(u);
            setLoading(false);
        });
        return () => unsub();
    }, []);

    useEffect(() => {
        if (response?.type === 'success') {
            const { authentication } = response;
            if (authentication?.accessToken) {
                const credential = GoogleAuthProvider.credential(
                    authentication.idToken,
                    authentication.accessToken
                );
                signInWithCredential(auth, credential).catch(error => console.error('Error signing in with Google:', error));
            }
        } else if (response?.type === 'error' || response?.type === 'cancel') {
            console.log('Google Auth Response:', response);
        }
    }, [response]);

    const updateDisplayNameMutation = useMutation({
        mutationFn: async (newDisplayName: string) => {
            if (!user) throw new Error('Kullanıcı oturumu açık değil');
            if (viewAs) return;

            await updateProfile(user, { displayName: newDisplayName });

            const profileRef = doc(db, 'users', user.uid, 'profile', 'info');
            const updatedProfile: UserProfile = {
                displayName: newDisplayName,
                email: user.email || '',
                ...(user.photoURL ? { photoURL: user.photoURL } : {}),
                updatedAt: Date.now()
            };

            await setDoc(profileRef, updatedProfile, { merge: true });
            const publicProfileRef = doc(db, 'users', user.uid, 'profile', 'public');
            await setDoc(publicProfileRef, { displayName: newDisplayName }, { merge: true });
            // Not awaited: the name is saved either way, and a hatim left behind is renamed when it is opened
            void HatimService.syncCreatorName(user.uid, newDisplayName)
                .catch(error => console.warn('Could not sync name on hatims:', error));
            await user.reload();
            return updatedProfile;
        },
        onSuccess: (updatedProfile) => {
            queryClient.setQueryData(profileQueryKey, updatedProfile);
        },
    });

    const updateDisplayName = async (newDisplayName: string) => {
        try {
            await updateDisplayNameMutation.mutateAsync(newDisplayName);
        } catch (error) {
            console.error('Error updating display name:', error);
            throw error;
        }
    };

    const signInWithGoogle = async () => {
        try {
            if (Platform.OS === 'web') {
                const bridge = desktopBridge();
                if (bridge) {
                    const credential = await desktopGoogleCredential(bridge);
                    if (credential) await signInWithCredential(auth, credential);
                } else {
                    await signInWithPopup(auth, googleProvider);
                }
            } else {
                await promptAsync();
            }
        } catch (error) {
            console.error('Error signing in with Google:', error);
        }
    };

    const signOutUser = async () => {
        if (viewAs) return exitViewAs();
        const uid = auth.currentUser?.uid;
        if (!uid) return;
        endingSession.current = true;
        try {
            const [talksSent, sent] = await Promise.all([pushTalksAndActivity(uid), flushBeforeSignOut()]);
            // Changes that didn't reach the account stay on the device for its next sign-in
            const wipe = talksSent && sent;
            if (wipe) await noteSignOutWipe(uid);
            await signOut(auth);
            if (wipe) await restartApp();
        } finally {
            endingSession.current = false;
        }
    };

    /** Asks Apple for a sign-in; returns the Firebase credential and the one-time authorization code (null if cancelled). */
    const requestAppleCredential = async () => {
        const rawNonce = Crypto.randomUUID();
        const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
        try {
            const apple = await AppleAuthentication.signInAsync({
                requestedScopes: [
                    AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
                    AppleAuthentication.AppleAuthenticationScope.EMAIL,
                ],
                nonce: hashedNonce,
            });
            if (!apple.identityToken) throw new Error('Apple returned no identity token');
            const credential = new OAuthProvider('apple.com').credential({ idToken: apple.identityToken, rawNonce });
            return { credential, apple };
        } catch (error: any) {
            if (error?.code === 'ERR_REQUEST_CANCELED') return null;
            throw error;
        }
    };

    const signInWithApple = async () => {
        try {
            const result = await requestAppleCredential();
            if (!result) return;
            const { user: signedIn } = await signInWithCredential(auth, result.credential);
            // Apple sends the name only on the first sign-in
            const name = [result.apple.fullName?.givenName, result.apple.fullName?.familyName].filter(Boolean).join(' ');
            if (name && !signedIn.displayName) {
                await updateProfile(signedIn, { displayName: name });
                // The profile may already have been created without the name (onAuthStateChanged fires first)
                await setDoc(doc(db, 'users', signedIn.uid, 'profile', 'info'), { displayName: name, updatedAt: Date.now() }, { merge: true });
                await setDoc(doc(db, 'users', signedIn.uid, 'profile', 'public'), { displayName: name }, { merge: true });
                void queryClient.invalidateQueries({ queryKey: ['userProfile', signedIn.uid] });
            }
        } catch (error) {
            console.error('Error signing in with Apple:', error);
        }
    };

    const deleteAccount = async (): Promise<'deleted' | 'reauth' | 'cancelled'> => {
        // auth.currentUser is the admin while viewing as someone else
        if (viewAs) return 'cancelled';
        const current = auth.currentUser;
        if (!current) return 'cancelled';
        const isApple = current.providerData.some(p => p.providerId === 'apple.com');
        if (isApple && Platform.OS === 'ios') {
            // Fresh Apple sign-in: satisfies Firebase's recent-login check and gives the code to revoke the Apple token
            const result = await requestAppleCredential();
            if (!result) return 'cancelled';
            await reauthenticateWithCredential(current, result.credential);
            if (result.apple.authorizationCode) {
                await revokeAccessToken(auth, result.apple.authorizationCode).catch(e => console.error('Error revoking Apple token:', e));
            }
        } else if (Platform.OS === 'web') {
            const bridge = desktopBridge();
            if (bridge) {
                const credential = await desktopGoogleCredential(bridge);
                if (!credential) return 'cancelled';
                await reauthenticateWithCredential(current, credential);
            } else {
                await reauthenticateWithPopup(current, googleProvider);
            }
        }
        // Native Google sign-in comes back through a redirect, so it cannot be re-run inline. Check the server-side
        // auth time of a fresh token before touching any data: once the data is gone deleteUser must not be refused.
        const { claims } = await current.getIdTokenResult(true);
        const authTime = Number(claims.auth_time) * 1000;
        if (!(Date.now() - authTime < 4 * 60 * 1000)) return 'reauth';
        const { uid } = current;
        endingSession.current = true;
        setDeletingAccount(true);
        try {
            await deleteUserData(uid);
            await deleteUser(current);
        } catch (error: any) {
            endingSession.current = false;
            // Only a clock-skew edge case now; the data is gone, so a fresh sign-in and retry finishes the deletion
            if (error?.code === 'auth/requires-recent-login') return 'reauth';
            throw error;
        } finally {
            setDeletingAccount(false);
        }
        // The device copies go at the restart that follows the "deleted" message
        await noteSignOutWipe(uid);
        queryClient.clear();
        return 'deleted';
    };

    return (
        <AuthContext.Provider value={{ user, realUser, viewAs, userProfile, loading, signInWithGoogle, signInWithApple, appleSignInAvailable, googleSignInAvailable, deleteAccount, signOutUser, updateDisplayName }}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = (): AuthContextType => {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error('useAuth must be used within AuthProvider');
    return ctx;
};
