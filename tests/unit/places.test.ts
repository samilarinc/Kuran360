export { };

let mockPermission = 'granted';
let mockKnown: () => Promise<unknown> = async () => null;
const mockCurrent = jest.fn(async (): Promise<unknown> => at(1, 2));
const at = (latitude: number, longitude: number) => ({ coords: { latitude, longitude } });

jest.mock('expo-location', () => ({
    Accuracy: { High: 4, Balanced: 3 },
    requestForegroundPermissionsAsync: async () => ({ status: mockPermission }),
    getLastKnownPositionAsync: () => mockKnown(),
    getCurrentPositionAsync: () => mockCurrent(),
}));

const load = () => require('@/services/places') as typeof import('@/services/places');

const HERE = { lat: 41.012345, lng: 28.987654 };
const element = (id: number, lat: number, tags: Record<string, string> = { name: `M${id}` }) =>
    ({ type: 'node', id, lat, lon: HERE.lng, tags });
const realFetch = global.fetch;
let answer: { ok: boolean; status: number; elements?: unknown[] };
const mockFetch = jest.fn(async (_url: string, _init: { body: string }) => ({ ok: answer.ok, status: answer.status, json: async () => answer }));

beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    mockPermission = 'granted';
    mockKnown = async () => null;
    answer = { ok: true, status: 200, elements: [] };
    global.fetch = mockFetch as any;
});
afterEach(() => {
    jest.useRealTimers();
    global.fetch = realFetch;
});

const asked = () => decodeURIComponent(mockFetch.mock.calls[0][1].body);

describe('the device\'s position', () => {
    it('is none without permission', async () => {
        mockPermission = 'denied';
        expect(await load().getCurrentPoint()).toBeNull();
        expect(mockCurrent).not.toHaveBeenCalled();
    });

    it('takes a recent one, but measures again to pin a place', async () => {
        const { getCurrentPoint } = load();
        mockKnown = async () => at(5, 6);
        expect(await getCurrentPoint()).toEqual({ lat: 5, lng: 6 });
        expect(await getCurrentPoint(true)).toEqual({ lat: 1, lng: 2 });
        mockKnown = async () => { throw new Error('none'); };
        expect(await getCurrentPoint()).toEqual({ lat: 1, lng: 2 });
    });

    it('gives up when it never comes', async () => {
        jest.useFakeTimers();
        const { getCurrentPoint, PositionUnavailableError } = load();
        mockCurrent.mockImplementationOnce(() => new Promise(() => { }));
        // Settles only once the clock moves
        const failed = getCurrentPoint().catch((error: unknown) => error);
        await jest.advanceTimersByTimeAsync(10_000);
        expect(await failed).toBeInstanceOf(PositionUnavailableError);
    });
});

describe('mosques from OpenStreetMap', () => {
    it('does not tell the server exactly where the user is', async () => {
        await load().fetchNearbyMosques(HERE);
        expect(asked()).toContain('around:380,41.012,28.988');
        expect(asked()).not.toContain('41.012345');
        expect(load().coarseSearch(HERE, 5000)).toEqual({ lat: 41.01, lng: 28.99, radiusM: 5800 });
    });

    it('lists the named ones within the radius, nearest first', async () => {
        answer.elements = [
            element(1, HERE.lat + 0.002),
            element(2, HERE.lat + 0.001),
            element(3, HERE.lat + 0.01),
            element(4, HERE.lat, {}),
            { type: 'way', id: 5, center: { lat: HERE.lat, lon: HERE.lng }, tags: { 'name:tr': 'Yol' } },
        ];
        const { fetchNearbyMosques } = load();
        expect((await fetchNearbyMosques(HERE)).map(m => m.osmId)).toEqual(['way/5', 'node/2', 'node/1']);
        expect(await fetchNearbyMosques(HERE, 300, 1)).toHaveLength(1);
    });

    it('finds one by its id, and asks nothing for a bad id', async () => {
        const { fetchMosqueByOsmId } = load();
        expect(await fetchMosqueByOsmId('node/1;out')).toBeNull();
        expect(mockFetch).not.toHaveBeenCalled();
        expect(await fetchMosqueByOsmId('node/9')).toBeNull();
        answer.elements = [element(9, 41)];
        expect(await fetchMosqueByOsmId('node/9')).toEqual({ name: 'M9', osmId: 'node/9', lat: 41, lng: HERE.lng });
    });

    it('reports a failing or silent server', async () => {
        const { fetchNearbyMosques } = load();
        answer = { ok: false, status: 429 };
        await expect(fetchNearbyMosques(HERE)).rejects.toThrow('overpass 429');
        jest.useFakeTimers();
        mockFetch.mockImplementationOnce(() => new Promise(() => { }));
        // Settles only once the clock moves
        const failed = fetchNearbyMosques(HERE).catch((error: unknown) => error);
        await jest.advanceTimersByTimeAsync(20_000);
        expect(await failed).toEqual(new Error('timeout'));
    });
});

describe('showing a place', () => {
    it('writes the distance short', () => {
        const { formatDistance } = load();
        expect(formatDistance(347, 'tr-TR')).toBe('350 m');
        expect(formatDistance(2400, 'tr-TR')).toBe('2,4 km');
        expect(formatDistance(412_300, 'en-US')).toBe('412 km');
    });

    it('links to directions', () => {
        expect(load().directionsUrl({ lat: 1, lng: 2 })).toBe('https://www.google.com/maps/dir/?api=1&destination=1,2');
    });
});
