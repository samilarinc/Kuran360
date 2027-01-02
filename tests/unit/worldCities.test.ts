import type { RawCities } from '@/services/worldCities';
import cityList from '../../public/cities/1.json';

const mockFiles = new Map<string, string>();
let mockStatus = 200;
const mockDownload = jest.fn(async (_url: string, path: string) => { mockFiles.set(path, mockStatus === 200 ? JSON.stringify(mockRaw) : ''); return { status: mockStatus }; });
const mockRaw = {
    countries: [['DE', 'Germany', 'Almanya']], zones: ['Europe/Berlin'], regions: [], cities: [['Cologne', 'Köln', 0, 50.94, 6.96, 50, 0, -1]],
};

jest.mock('react-native', () => ({ Platform: { OS: 'android' }, PermissionsAndroid: {} }));
jest.mock('expo-location', () => ({}));
jest.mock('expo-document-picker', () => ({}));
jest.mock('@react-native-async-storage/async-storage', () => ({}));
jest.mock('../../modules/prayer-notification', () => ({ PrayerNotification: null }));
jest.mock('expo-file-system/legacy', () => ({
    documentDirectory: 'file:///docs/',
    getInfoAsync: async (path: string) => ({ exists: mockFiles.has(path) }),
    downloadAsync: (url: string, path: string) => mockDownload(url, path),
    moveAsync: async ({ from, to }: { from: string; to: string }) => { mockFiles.set(to, mockFiles.get(from)!); mockFiles.delete(from); },
    deleteAsync: async (path: string) => { mockFiles.delete(path); },
    readAsStringAsync: async (path: string) => mockFiles.get(path),
}));

const cities = () => require('@/services/worldCities') as typeof import('@/services/worldCities');
const places = () => require('@/services/prayerPlace') as typeof import('@/services/prayerPlace');

describe('the list on the site', () => {
    const { indexCities, searchCities, nearestCity } = cities();
    const list = indexCities(cityList as unknown as RawCities);
    const find = (query: string, language = 'tr', limit = 5) => searchCities(list, query, language, limit).map(city => `${city.name}, ${city.country}`);

    it('has every city where the index says', () => {
        expect(list.starts.at(-1)).toBeGreaterThan(0);
        expect(list.text.slice(list.starts[0]).startsWith('#sha')).toBe(true);
        expect(list.text.match(/#/g)).toHaveLength(list.raw.cities.length);
    });

    it.each([
        ['londra', 'London, GB'], ['LONDON', 'London, GB'], ['münih', 'Munich, DE'], ['sao paulo', 'São Paulo, BR'],
        ['kopenhag', 'Copenhagen, DK'], ['lodz', 'Łódź, PL'], ['new york', 'New York'], ['clermont ferrand', 'Clermont-Ferrand, FR'],
    ])('finds %s whatever the letters', (query, wanted) => {
        expect(find(query, 'en')[0]).toContain(wanted);
    });

    it('takes the largest first, and a country after the name', () => {
        expect(find('paris')[0]).toBe('Paris, FR');
        expect(find('berlin almanya')[0]).toBe('Berlin, DE');
        expect(find('berlin united')[0]).toMatch(/^Berlin, US$/);
        expect(find('hollanda').every(city => city.endsWith(', NL'))).toBe(true);
        expect(find('zzzz')).toEqual([]);
        expect(find('#')).toEqual([]);
    });

    it('finds a city by what its own country calls it', () => {
        const munich = ['Munich', 'Münih', 0, 48.14, 11.58, 520, 0, -1, 'München'];
        const own = ['Nürnberg', '', 0, 49.45, 11.08, 309, 0, -1, 'Nuremberg'];
        const few = indexCities({ ...mockRaw, cities: [munich, own, ...mockRaw.cities] } as unknown as RawCities);
        for (const query of ['münchen', 'munchen', 'münih', 'munich']) {
            expect(searchCities(few, query, 'en').map(city => city.name)).toEqual(['Munich']);
        }
        expect(searchCities(few, 'nuremberg', 'tr').map(city => city.name)).toEqual(['Nürnberg']);
        expect(searchCities(few, 'koln', 'tr').map(city => city.name)).toEqual(['Köln']);
    });

    it('answers in the language asked for, whole', () => {
        const [london] = searchCities(list, 'london', 'tr', 1);
        expect(london).toMatchObject({ name: 'Londra', country: 'GB', countryName: 'Birleşik Krallık', zone: 'Europe/London', region: null });
        expect(searchCities(list, 'london', 'en', 1)[0]).toMatchObject({ name: 'London', countryName: 'United Kingdom' });
    });

    it('finds the nearest city of a country, not one across the border', () => {
        // Kehl is on the other bank of the Rhine from Strasbourg
        const kehl = { latitude: 48.573, longitude: 7.815 };
        expect(nearestCity(list, kehl, 'DE', 'de')!.city.country).toBe('DE');
        expect(nearestCity(list, kehl, 'FR', 'de')!.city.name).toBe('Strasbourg');
        expect(nearestCity(list, { latitude: 35.336, longitude: 33.317 }, 'CY', 'tr')).toMatchObject({ city: { name: 'Girne' }, distance: expect.any(Number) });
        expect(nearestCity(list, kehl, 'XX', 'de')).toBeNull();
    });
});

describe('searching', () => {
    beforeEach(() => { jest.resetModules(); mockFiles.clear(); mockDownload.mockClear(); mockStatus = 200; });

    it('finds places in Türkiye at once and asks for the list only once', async () => {
        const { searchTurkishPlaces, searchPlaces } = places();
        expect(searchTurkishPlaces('karadeniz ereğli')[0].location).toMatchObject({ cityName: 'Zonguldak', country: 'TR' });
        expect(searchTurkishPlaces('IĞDIR')[0].location.districtName).toBeNull();
        expect(mockDownload).not.toHaveBeenCalled();
        expect(await searchPlaces('kol', 'tr')).toEqual(expect.arrayContaining([{
            countryName: 'Almanya', location: expect.objectContaining({ cityName: 'Köln', country: 'DE', zone: 'Europe/Berlin', height: 50 }),
        }]));
        expect((await searchPlaces('köln', 'tr'))).toHaveLength(1);
        expect(mockDownload).toHaveBeenCalledTimes(1);
        expect(mockDownload.mock.calls[0][0]).toBe('https://kuran360.com/cities/1.json');
        jest.resetModules();
        await cities().loadCities();
        expect(mockDownload).toHaveBeenCalledTimes(1);
    });

    it('leads from a district without a table of its own to the place whose times it has', () => {
        const { searchTurkishPlaces } = places();
        const found = (query: string) => searchTurkishPlaces(query).map(({ district, location }) => [district, location.cityName, location.districtName]);
        expect(found('kadıköy')).toEqual([['Kadıköy', 'Istanbul', null]]);
        expect(found('Cankaya ankara')).toEqual([['Çankaya', 'Ankara', null]]);
        expect(found('kemalpaşa artvin')).toEqual([['Kemalpaşa', 'Artvin', 'Hopa']]);
        expect(found('derecik')).toEqual([['Derecik', 'Hakkari', 'Semdinli']]);
        expect(found('marmara ereğlisi')).toEqual(found('Marmaraereğlisi'));
        expect(found('istanbul')[0]).toEqual([undefined, 'Istanbul', null]);
    });

    it('tries again after a failed download', async () => {
        const { searchPlaces } = places();
        mockStatus = 404;
        await expect(searchPlaces('köln', 'tr')).rejects.toThrow('404');
        mockStatus = 200;
        expect(await searchPlaces('köln', 'tr')).toHaveLength(1);
    });
});
