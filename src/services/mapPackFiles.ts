import * as Crypto from 'expo-crypto';
import { File } from 'expo-file-system';
import * as FileSystem from 'expo-file-system/legacy';

/** Where the map packs' files are kept: the documents folder here, IndexedDB on the web (mapPackFiles.web.ts) */

const DIR = `${FileSystem.documentDirectory}map-packs/`;

const toHex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, '0')).join('');

/** Downloads a file and resolves with its sha256 */
export const saveFile = async (name: string, url: string, onBytes: (received: number) => void, signal?: AbortSignal): Promise<string> => {
    if (signal?.aborted) throw new Error('Aborted');
    await FileSystem.makeDirectoryAsync(DIR, { intermediates: true });
    const task = FileSystem.createDownloadResumable(url, DIR + name, {}, ({ totalBytesWritten }) => onBytes(totalBytesWritten));
    const abort = () => { void task.cancelAsync(); };
    signal?.addEventListener('abort', abort);
    try {
        const result = await task.downloadAsync();
        if (signal?.aborted) throw new Error('Aborted');
        if (result?.status !== 200) throw new Error(`HTTP ${result?.status}`);
    } finally {
        signal?.removeEventListener('abort', abort);
    }
    return toHex(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, await new File(DIR + name).bytes()));
};

/** Free room on the device, null when unknown */
export const freeBytes = (): Promise<number | null> => FileSystem.getFreeDiskStorageAsync().catch(() => null);

export const hasFiles = async (names: string[]): Promise<boolean> =>
    (await Promise.all(names.map(name => FileSystem.getInfoAsync(DIR + name)))).every(info => info.exists);

export const deleteFiles = async (names: string[]): Promise<void> => {
    await Promise.all(names.map(name => FileSystem.deleteAsync(DIR + name, { idempotent: true })));
};

/** A piece of a file in base64, which is how it reaches the map's page */
export const readPiece = (name: string, offset: number, length: number): Promise<string | ArrayBuffer> =>
    FileSystem.readAsStringAsync(DIR + name, { encoding: FileSystem.EncodingType.Base64, position: offset, length });

export const readFile = async (name: string): Promise<ArrayBuffer> => {
    const bytes = await new File(DIR + name).bytes();
    return bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer as ArrayBuffer : bytes.slice().buffer as ArrayBuffer;
};

export const readText = (name: string): Promise<string> => FileSystem.readAsStringAsync(DIR + name);
