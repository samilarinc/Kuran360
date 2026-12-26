import { getReciter } from '@/constants/reciters';
import { unitSize } from '@/utils/offlineAudioUnits';

const RECITER = 'ea_alafasy';
const OTHER = 'ea_husary';
const DIR = `file:///docs/audio/${RECITER}/`;
const KEVSER = { kind: 'surah', number: 108 } as const;
const IHLAS = { kind: 'surah', number: 112 } as const;
const KEVSER_IDS = ['108001', '108002', '108003'];
const urlOf = (id: string) => `${getReciter(RECITER).folder}/${id}.mp3`;

let mockOS = 'android';
const mockFiles = new Set<string>();
/** Decides a download: a status, or a promise a test settles later */
let mockAnswer: (url: string) => number | Promise<number> = () => 200;
let mockFree = 50e9;
let mockNetworkListener: ((state: { type: string }) => void) | null = null;
let mockNetworkType = 'WIFI';
const mockDownload = jest.fn(async (url: string, to: string) => {
    const status = await mockAnswer(url);
    mockFiles.add(to);
    return { status };
});

jest.mock('react-native', () => ({ Platform: { get OS() { return mockOS; } } }));
jest.mock('@/i18n', () => ({ __esModule: true, default: { t: (key: string) => key } }));
jest.mock('@/constants/nativeFeatures', () => ({ HAS_VC56_NATIVE: true }));
jest.mock('expo-file-system/legacy', () => ({
    documentDirectory: 'file:///docs/',
    getInfoAsync: async (path: string) => ({ exists: [...mockFiles].some(file => file.startsWith(path)) }),
    readDirectoryAsync: async (dir: string) => [...mockFiles].filter(file => file.startsWith(dir)).map(file => file.slice(dir.length)),
    makeDirectoryAsync: async () => { },
    getFreeDiskStorageAsync: async () => mockFree,
    downloadAsync: (url: string, to: string) => mockDownload(url, to),
    moveAsync: async ({ from, to }: { from: string; to: string }) => { mockFiles.delete(from); mockFiles.add(to); },
    deleteAsync: async (path: string) => { [...mockFiles].filter(file => file.startsWith(path)).forEach(file => mockFiles.delete(file)); },
}));
jest.mock('expo-network', () => ({
    NetworkStateType: { WIFI: 'WIFI', ETHERNET: 'ETHERNET', CELLULAR: 'CELLULAR' },
    addNetworkStateListener: (listener: (state: { type: string }) => void) => {
        mockNetworkListener = listener;
        return { remove: () => { mockNetworkListener = null; } };
    },
    getNetworkStateAsync: async () => ({ type: mockNetworkType }),
}));

const load = () => ({
    ...require('@/services/offlineAudio') as typeof import('@/services/offlineAudio'),
    ...require('@/services/downloads') as typeof import('@/services/downloads'),
});
/** Lets everything that can finish without a held download do so */
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(resolve => { setImmediate(resolve); }); };
/** Holds every download until it is released */
const holdDownloads = () => {
    const waiting: ((status: number) => void)[] = [];
    mockAnswer = () => new Promise<number>(resolve => { waiting.push(resolve); });
    return () => {
        mockAnswer = () => 200;
        waiting.splice(0).forEach(resolve => resolve(200));
    };
};

beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    mockOS = 'android';
    mockFiles.clear();
    mockAnswer = () => 200;
    mockFree = 50e9;
    mockNetworkListener = null;
    mockNetworkType = 'WIFI';
});

describe('downloading on the device', () => {
    it('saves a surah, plays it from the device and empties the queue', async () => {
        const audio = load();
        expect(await audio.resolveVerseAudio(urlOf('108001'))).toBe(urlOf('108001'));
        expect(audio.downloadAudioUnit(RECITER, KEVSER)).toBe('started');
        await settle();
        expect([...audio.getDownloadedFiles(RECITER)].sort()).toEqual(KEVSER_IDS);
        expect([...mockFiles].sort()).toEqual(KEVSER_IDS.map(id => `${DIR}${id}.mp3`));
        expect(await audio.resolveVerseAudio(urlOf('108001'))).toBe(`${DIR}108001.mp3`);
        expect(audio.getReciterUsedBytes(RECITER)).toBe(unitSize(RECITER, KEVSER).bytes);
        expect(audio.getAudioQueue()).toMatchObject({ reciterId: null, current: null, pending: [], paused: [] });
    });

    it('fetches only the verses that are missing', async () => {
        mockFiles.add(`${DIR}108002.mp3`);
        load().downloadAudioUnit(RECITER, KEVSER);
        await settle();
        expect(mockDownload.mock.calls.map(([url]) => url).sort()).toEqual([urlOf('108001'), urlOf('108003')]);
    });

    it('reads what is on the device and clears files cut off by a closed app', async () => {
        mockFiles.add(`${DIR}108001.mp3`).add(`${DIR}108002.mp3.part`).add(`${DIR}notes.txt`);
        const audio = load();
        await audio.loadOfflineAudio();
        await settle();
        expect([...audio.getDownloadedFiles(RECITER)]).toEqual(['108001']);
        expect([...mockFiles]).toEqual([`${DIR}108001.mp3`, `${DIR}notes.txt`]);
    });

    it('tries a failed file again', async () => {
        let failures = 2;
        mockAnswer = url => (url === urlOf('108002') && failures-- > 0 ? 500 : 200);
        const audio = load();
        audio.downloadAudioUnit(RECITER, KEVSER);
        await settle();
        expect(audio.getDownloadedFiles(RECITER).size).toBe(3);
    });

    it('keeps a unit that failed for good, with its error, and resumes it', async () => {
        mockAnswer = url => (url === urlOf('108002') ? 404 : 200);
        const audio = load();
        audio.downloadAudioUnit(RECITER, KEVSER);
        audio.downloadAudioUnit(RECITER, IHLAS);
        await settle();
        expect(audio.getAudioQueue()).toMatchObject({ reciterId: RECITER, pending: [], paused: [KEVSER, IHLAS] });
        expect(audio.getDownloadState(audio.audioDownloadKey(RECITER, KEVSER)).error).toBe('HTTP 404');
        expect([...mockFiles].filter(file => file.includes('108002'))).toEqual([]);

        mockAnswer = () => 200;
        audio.resumeAudioQueue();
        await settle();
        expect(audio.getDownloadedFiles(RECITER).size).toBe(7);
        expect(audio.getAudioQueue().reciterId).toBeNull();
    });

    it('does not start when the device would run full', async () => {
        mockFree = 200e6;
        const audio = load();
        audio.downloadAudioUnit(RECITER, KEVSER);
        await settle();
        expect(mockDownload).not.toHaveBeenCalled();
        expect(audio.getDownloadState(audio.audioDownloadKey(RECITER, KEVSER)).error).toBe('offlineAudio.errors.noSpace');
    });
});

describe('the queue', () => {
    it('takes one reciter at a time and each unit once', async () => {
        const release = holdDownloads();
        const audio = load();
        expect(audio.downloadAudioUnit(RECITER, KEVSER)).toBe('started');
        expect(audio.downloadAudioUnit(RECITER, KEVSER)).toBe('queued');
        expect(audio.downloadAudioUnit(RECITER, IHLAS)).toBe('queued');
        expect(audio.downloadAudioUnit(OTHER, KEVSER)).toBe('busy');
        expect(audio.getAudioQueue()).toMatchObject({ current: KEVSER, pending: [IHLAS] });
        await settle();
        release();
        await settle();
        expect(audio.getDownloadedFiles(RECITER).size).toBe(7);
    });

    it('drops the smaller units when the whole reciter is asked for', () => {
        holdDownloads();
        const audio = load();
        audio.downloadAudioUnit(RECITER, KEVSER);
        audio.downloadAudioUnit(RECITER, IHLAS);
        audio.downloadAudioUnit(RECITER, { kind: 'all' });
        expect(audio.getAudioQueue().pending).toEqual([{ kind: 'all' }]);
    });

    it('pauses without an error and goes on where it stopped', async () => {
        const release = holdDownloads();
        const audio = load();
        audio.downloadAudioUnit(RECITER, KEVSER);
        audio.downloadAudioUnit(RECITER, IHLAS);
        await settle();
        audio.pauseAudioQueue();
        expect(audio.getAudioQueue()).toMatchObject({ current: null, pending: [], paused: [KEVSER, IHLAS] });
        release();
        await settle();
        expect(audio.getAudioQueue().paused).toEqual([KEVSER, IHLAS]);
        expect(audio.getDownloadState(audio.audioDownloadKey(RECITER, KEVSER)).error).toBeNull();
        audio.resumeAudioQueue();
        await settle();
        expect(audio.getDownloadedFiles(RECITER).size).toBe(7);
    });

    it('lets another reciter replace a paused queue', async () => {
        const release = holdDownloads();
        const audio = load();
        audio.downloadAudioUnit(RECITER, KEVSER);
        await settle();
        audio.pauseAudioQueue();
        release();
        await settle();
        expect(audio.downloadAudioUnit(OTHER, KEVSER)).toBe('started');
        await settle();
        expect(audio.getDownloadedFiles(OTHER).size).toBe(3);
    });

    it('cancelling can delete what this queue downloaded, but not older files', async () => {
        mockFiles.add(`${DIR}108001.mp3`);
        mockAnswer = url => (url === urlOf('108003') ? 404 : 200);
        const audio = load();
        audio.downloadAudioUnit(RECITER, KEVSER);
        await settle();
        expect(audio.getDownloadedFiles(RECITER).size).toBe(2);
        await audio.cancelAudioQueue(true);
        expect([...audio.getDownloadedFiles(RECITER)]).toEqual(['108001']);
        expect(audio.getAudioQueue().reciterId).toBeNull();
    });
});

describe('deleting', () => {
    it('deletes one surah, then the whole reciter', async () => {
        const audio = load();
        audio.downloadAudioUnit(RECITER, KEVSER);
        audio.downloadAudioUnit(RECITER, IHLAS);
        await settle();
        await audio.deleteAudioUnit(RECITER, KEVSER);
        expect([...audio.getDownloadedFiles(RECITER)].every(id => id.startsWith('112'))).toBe(true);
        await audio.deleteReciterAudio(RECITER);
        expect(audio.getDownloadedFiles(RECITER).size).toBe(0);
        expect(mockFiles.size).toBe(0);
    });
});

describe('only on Wi-Fi', () => {
    it('waits on mobile data and goes on when Wi-Fi returns', async () => {
        mockNetworkType = 'CELLULAR';
        const audio = load();
        audio.setAudioWifiOnly(true);
        await settle();
        audio.downloadAudioUnit(RECITER, KEVSER);
        await settle();
        expect(mockDownload).not.toHaveBeenCalled();
        expect(audio.getAudioQueue()).toMatchObject({ waitingForWifi: true, pending: [KEVSER] });
        mockNetworkListener!({ type: 'WIFI' });
        await settle();
        expect(audio.getDownloadedFiles(RECITER).size).toBe(3);
    });

    it('puts a running unit back in front when Wi-Fi is lost', async () => {
        const release = holdDownloads();
        const audio = load();
        audio.setAudioWifiOnly(true);
        await settle();
        audio.downloadAudioUnit(RECITER, KEVSER);
        audio.downloadAudioUnit(RECITER, IHLAS);
        await settle();
        mockNetworkListener!({ type: 'CELLULAR' });
        release();
        await settle();
        expect(audio.getAudioQueue()).toMatchObject({ waitingForWifi: true, current: null, pending: [KEVSER, IHLAS], paused: [] });
    });

    it('starts at once when the option is turned off', async () => {
        mockNetworkType = 'CELLULAR';
        const audio = load();
        audio.setAudioWifiOnly(true);
        await settle();
        audio.downloadAudioUnit(RECITER, KEVSER);
        await settle();
        audio.setAudioWifiOnly(false);
        await settle();
        expect(audio.getDownloadedFiles(RECITER).size).toBe(3);
        expect(mockNetworkListener).toBeNull();
    });
});

describe('on the web', () => {
    const g = globalThis as any;
    const cached = new Map<string, unknown>();

    beforeEach(() => {
        mockOS = 'web';
        cached.clear();
        g.caches = {
            open: async () => ({
                keys: async () => [...cached.keys()].map(url => ({ url })),
                put: async (url: string, response: unknown) => { cached.set(url, response); },
                match: async (url: string) => cached.get(url),
                delete: async (url: string) => cached.delete(url),
            }),
        };
        jest.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('sound'));
    });
    afterEach(() => {
        delete g.caches;
        jest.restoreAllMocks();
    });

    it('keeps the files in the browser cache and plays them from there', async () => {
        const audio = load();
        audio.downloadAudioUnit(RECITER, KEVSER);
        await settle();
        expect([...cached.keys()].sort()).toEqual(KEVSER_IDS.map(urlOf));
        expect(await audio.resolveVerseAudio(urlOf('108001'))).toMatch(/^blob:/);
        await audio.deleteReciterAudio(RECITER);
        expect(cached.size).toBe(0);
    });

    it('goes back to streaming when the browser cleared the file', async () => {
        cached.set(urlOf('108001'), new Response('sound'));
        const audio = load();
        await audio.loadOfflineAudio();
        cached.clear();
        expect(await audio.resolveVerseAudio(urlOf('108001'))).toBe(urlOf('108001'));
        expect(audio.getDownloadedFiles(RECITER).size).toBe(0);
    });
});
