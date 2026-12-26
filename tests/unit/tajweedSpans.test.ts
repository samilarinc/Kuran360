let mockOS = 'android';
const mockFiles = new Map<string, string>();
let mockServer = { status: 200, body: '' };
const mockDownload = jest.fn(async (_url: string, to: string) => {
    mockFiles.set(to, mockServer.body);
    return { status: mockServer.status };
});
/** Effects of the "rendered" verses, run by render() the way React would */
let mockEffects: (() => void | (() => void))[] = [];
const mockRerender = jest.fn();

export { };

jest.mock('react', () => ({
    useReducer: () => [0, mockRerender],
    useEffect: (effect: () => void) => { mockEffects.push(effect); },
}));
jest.mock('react-native', () => ({ Platform: { get OS() { return mockOS; } } }));
jest.mock('expo-file-system/legacy', () => ({
    documentDirectory: 'file:///docs/',
    getInfoAsync: async (path: string) => ({ exists: mockFiles.has(path) }),
    readAsStringAsync: async (path: string) => mockFiles.get(path),
    downloadAsync: (url: string, to: string) => mockDownload(url, to),
    moveAsync: async ({ from, to }: { from: string; to: string }) => { mockFiles.set(to, mockFiles.get(from)!); mockFiles.delete(from); },
    deleteAsync: async (path: string) => { mockFiles.delete(path); },
}));

const SPANS = [[0, 2, 1]];
const MAP = JSON.stringify({ '2:255': SPANS });
const FILE = 'file:///docs/tajweed-v1.json';

const load = () => (require('@/services/tajweed') as typeof import('@/services/tajweed')).useTajweedSpans;
/** A verse on screen: its spans now, then the start of the load */
const render = async (hook: ReturnType<typeof load>, enabled = true, verse = 255) => {
    const result = hook(2, verse, enabled);
    const cleanups = mockEffects.splice(0).map(effect => effect());
    for (let i = 0; i < 20; i++) await Promise.resolve();
    return { result, unmount: () => cleanups.forEach(cleanup => cleanup?.()) };
};

beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 5, 1));
    mockOS = 'android';
    mockFiles.clear();
    mockServer = { status: 200, body: MAP };
    mockEffects = [];
    jest.spyOn(console, 'warn').mockImplementation(() => { });
});
afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
});

it('loads nothing while coloring is off', async () => {
    const hook = load();
    expect((await render(hook, false)).result).toBeNull();
    expect(mockDownload).not.toHaveBeenCalled();
});

it('downloads once for all verses on screen and redraws them', async () => {
    const hook = load();
    expect((await render(hook)).result).toBeNull();
    expect(mockRerender).toHaveBeenCalledTimes(1);
    expect((await render(hook)).result).toEqual(SPANS);
    expect((await render(hook, true, 1)).result).toBeNull();
    expect((await render(hook, false)).result).toBeNull();
    expect(mockDownload).toHaveBeenCalledTimes(1);
    expect([...mockFiles.keys()]).toEqual([FILE]);
});

it('does not redraw a verse that left the screen while loading', async () => {
    const hook = load();
    hook(2, 255, true);
    const [effect] = mockEffects.splice(0);
    (effect() as () => void)();
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect(mockRerender).not.toHaveBeenCalled();
});

it('reads the file it already has without the network', async () => {
    mockFiles.set(FILE, MAP);
    const hook = load();
    await render(hook);
    expect((await render(hook)).result).toEqual(SPANS);
    expect(mockDownload).not.toHaveBeenCalled();
});

it('leaves the text plain after a failure and tries again only after a while', async () => {
    mockServer = { status: 404, body: '' };
    const hook = load();
    (await render(hook)).unmount();
    expect(mockFiles.size).toBe(0);
    mockServer = { status: 200, body: MAP };
    jest.advanceTimersByTime(29_000);
    expect((await render(hook)).result).toBeNull();
    expect(mockDownload).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1_000);
    await render(hook);
    expect((await render(hook)).result).toEqual(SPANS);
});

it('throws a broken file away so it is downloaded again', async () => {
    mockFiles.set(FILE, '{broken');
    const hook = load();
    await render(hook);
    expect(mockFiles.size).toBe(0);
    jest.advanceTimersByTime(30_000);
    await render(hook);
    expect((await render(hook)).result).toEqual(SPANS);
});

it.each([[200, SPANS], [500, null]])('the website reads them from itself (answer %i)', async (status, spans) => {
    mockOS = 'web';
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(MAP, { status }));
    const hook = load();
    await render(hook);
    expect((await render(hook)).result).toEqual(spans);
    expect(fetchMock).toHaveBeenCalledWith('/tajweed.json');
});
