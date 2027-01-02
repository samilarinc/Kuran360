/**
 * A tester's personal link to the MCP server (server/mcp), in mcpLinks/{SHA-256 of its secret}. Firestore knows only the
 * hash, so the link itself stays on the device that made it. One link each: a new one replaces what was there.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { collection, doc, getDocsFromServer, query, serverTimestamp, where, writeBatch } from '@/services/firestore';
import { db } from '@/services/firebase';

const COLLECTION = 'mcpLinks';
const ADDRESS = 'https://kuran360.com/mcp/';
/** Removed when signing out, see services/deviceAccount.ts */
const SECRETS_KEY = 'mcpLink.v1';
/** 192 bits; server/mcp/access.go expects this length */
const SECRET_BYTES = 24;

export interface McpLink {
    /** null when it was made on another device */
    url: string | null;
}

const hashOf = async (secret: string) =>
    (await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, secret)).toLowerCase();

// Not getRandomBytes, which uses Math.random in some development builds
const makeSecret = async () =>
    Array.from(await Crypto.getRandomBytesAsync(SECRET_BYTES), byte => byte.toString(16).padStart(2, '0')).join('');

// From the server: with an old copy a link that is replaced would stay open
const fetchDocs = async (uid: string) =>
    (await getDocsFromServer(query(collection(db, COLLECTION), where('uid', '==', uid)))).docs;

/** The secrets made here. Two after a renewal that was cut short: then only Firestore knows which of them is the link. */
const readSecrets = async (): Promise<string[]> => (await AsyncStorage.getItem(SECRETS_KEY))?.split(' ') ?? [];
const keepSecrets = (secrets: string[]) => AsyncStorage.setItem(SECRETS_KEY, secrets.join(' '));

const findLive = async (secrets: string[], docs: { id: string }[]) => {
    const hashes = await Promise.all(secrets.map(hashOf));
    return secrets.find((_, i) => docs.some(d => d.id === hashes[i]));
};

export const fetchMcpLink = async (uid: string): Promise<McpLink | null> => {
    const [docs, secrets] = await Promise.all([fetchDocs(uid), readSecrets()]);
    if (!docs.length) return null;
    const live = await findLive(secrets, docs);
    return { url: live ? ADDRESS + live : null };
};

/**
 * Makes the link, or a new one in place of all the person has: renewing on two devices at once leaves one from each. An
 * old one stops working once the server asks again, within 5 minutes.
 */
export const renewMcpLink = async (uid: string): Promise<McpLink> => {
    const secret = await makeSecret();
    const [docs, secrets, hash] = await Promise.all([fetchDocs(uid), readSecrets(), hashOf(secret)]);
    const live = await findLive(secrets, docs);
    const batch = writeBatch(db);
    docs.forEach(d => batch.delete(d.ref));
    batch.set(doc(db, COLLECTION, hash), { uid, createdAt: serverTimestamp() });
    // Before the commit, or a crash right after it would leave a link nobody knows
    await keepSecrets(live ? [secret, live] : [secret]);
    await batch.commit();
    await keepSecrets([secret]).catch(error => console.warn('Could not forget the old link:', error));
    return { url: ADDRESS + secret };
};

const removeLinks = async (docs: Awaited<ReturnType<typeof fetchDocs>>) => {
    const batch = writeBatch(db);
    docs.forEach(d => batch.delete(d.ref));
    await batch.commit();
    await AsyncStorage.removeItem(SECRETS_KEY);
};

export const deleteMcpLink = async (uid: string): Promise<void> => removeLinks(await fetchDocs(uid));

/**
 * For deleting the account. Everyone may list their own links, so a refusal means that Firestore has no rules for links:
 * then there is none to remove, and the account must still go. A link that is found but not removed is an error as ever.
 */
export const deleteMcpLinkWithAccount = async (uid: string): Promise<void> => {
    const docs = await fetchDocs(uid).catch(error => {
        if (error?.code !== 'permission-denied') throw error;
        console.warn('No access to links for AI apps, so none to delete:', error);
        return [];
    });
    await removeLinks(docs);
};
