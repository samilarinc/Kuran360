import * as Crypto from 'expo-crypto';

const DATABASE = 'kuran360-maps';
const STORE = 'files';

const toHex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, '0')).join('');

let opening: Promise<IDBDatabase> | null = null;
const database = (): Promise<IDBDatabase> => {
    opening ??= new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(DATABASE, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    }).catch(error => {
        opening = null;
        throw error;
    });
    return opening;
};

const run = async <T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const transaction = (await database()).transaction(STORE, mode);
    return new Promise((resolve, reject) => {
        const request = work(transaction.objectStore(STORE));
        // A write only counts once its transaction is through: a full disk fails there
        transaction.oncomplete = () => resolve(request.result);
        transaction.onerror = transaction.onabort = () => reject(transaction.error ?? request.error);
    });
};

/** The pieces of one file are asked for by the dozen: keep its handle */
const blobs = new Map<string, Promise<Blob>>();
const blobOf = (name: string): Promise<Blob> => {
    const known = blobs.get(name);
    if (known) return known;
    const found = run<Blob | undefined>('readonly', store => store.get(name)).then(blob => {
        if (!blob) throw new Error(`No ${name}`);
        return blob;
    });
    found.catch(() => blobs.delete(name));
    blobs.set(name, found);
    return found;
};

export const saveFile = async (name: string, url: string, onBytes: (received: number) => void, signal?: AbortSignal): Promise<string> => {
    const response = await fetch(url, { signal, cache: 'no-store' });
    if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
    const reader = response.body.getReader();
    const chunks: BlobPart[] = [];
    let received = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value as BlobPart);
        received += value.length;
        onBytes(received);
    }
    const blob = new Blob(chunks);
    const hash = toHex(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new Uint8Array(await blob.arrayBuffer())));
    await run('readwrite', store => store.put(blob, name));
    return hash;
};

export const freeBytes = async (): Promise<number | null> => {
    const { quota, usage = 0 } = await navigator.storage?.estimate?.().catch(() => null) ?? {};
    return quota === undefined ? null : quota - usage;
};

export const hasFiles = async (names: string[]): Promise<boolean> =>
    (await Promise.all(names.map(name => run('readonly', store => store.count(name))))).every(count => count > 0);

export const deleteFiles = async (names: string[]): Promise<void> => {
    names.forEach(name => blobs.delete(name));
    await Promise.all(names.map(name => run('readwrite', store => store.delete(name))));
};

export const readPiece = async (name: string, offset: number, length: number): Promise<string | ArrayBuffer> =>
    (await blobOf(name)).slice(offset, offset + length).arrayBuffer();

export const readFile = async (name: string): Promise<ArrayBuffer> => (await blobOf(name)).arrayBuffer();

export const readText = async (name: string): Promise<string> => (await blobOf(name)).text();
