import { indexPlaces, mistakes, parsePlaces, PlaceKind, searchPlaces } from '@/utils/mapPlaces';

const KINDS: PlaceKind[] = ['hotel', 'gate', 'toilets', 'mosque'];
const LABELS: Record<string, string[]> = { hotel: ['Otel', 'Hotel'], gate: ['Kapı', 'Gate'], toilets: ['Tuvalet', 'Toilet'], mosque: ['Cami', 'Mosque'] };
const HARAM = { lat: 21.4225, lng: 39.8262 };

const index = indexPlaces(parsePlaces({
    kinds: KINDS,
    places: [
        [0, 2142094, 3982161, 'هلتن للأجنحة', 'Hilton Suites Jabal Omar Makkah'],
        [0, 2139702, 3987033, '', 'DoubleTree by Hilton Makkah Aziziyah', '', { street: 'King Khalid Rd' }],
        [0, 2141900, 3982700, 'فندق برج الساعة', 'Makkah Clock Royal Tower'],
        [1, 2142078, 3982488, '', '', '', { ref: '88' }],
        [1, 2142082, 3982464, '', '', '', { ref: '86' }],
        [1, 2142100, 3982500, 'باب الملك عبد العزيز', 'King Abdulaziz Gate', '', { ref: '1' }],
        [2, 2142500, 3982600, '', '', '', { sex: 'f' }],
        [2, 2150000, 3990000],
        [3, 2146281, 3994052, 'مسجد الزامل', 'Masjid as-Zamil'],
    ],
}), kind => LABELS[kind] ?? []);
const find = (query: string) => searchPlaces(index, query, HARAM).map(place => place.id);

describe('searching the places of a downloaded map', () => {
    it('finds a hotel however it is spelled, the nearest first', () => {
        for (const query of ['Hilton', 'hilten', 'HİLTON', 'hlton', 'hitlon']) expect(find(query)).toEqual([0, 1]);
        expect(find('hilton aziziyah')).toEqual([1]);
        expect(find('double tree')).toEqual([1]);
    });

    it('finds Arabic names with or without the article and the hamza', () => {
        expect(find('الساعه')).toEqual([2]);
        expect(find('برج')).toEqual([2]);
        expect(find('زامل')).toEqual([8]);
    });

    it('finds gates by number and only by the exact one', () => {
        expect(find('kapı 88')).toEqual([3]);
        expect(find('88')).toEqual([3]);
        expect(find('8')).toEqual([]);
    });

    it('knows the kinds, Turkish endings and Turkish words for the names on the signs', () => {
        expect(find('tuvalet')).toEqual([6, 7]);
        expect(find('hilton oteli')).toEqual([0, 1]);
        expect(find('kral abdulaziz kapısı')).toEqual([5]);
        expect(find('saat kulesi')).toEqual([2]);
        expect(find('zamil camii')).toEqual([8]);
    });

    it('finds nothing for nonsense or nothing', () => {
        expect(find('qwxyz')).toEqual([]);
        expect(find('  ')).toEqual([]);
    });
});

test('mistakes counts a swap once and gives up at the limit', () => {
    expect(mistakes('hilton', 'hitlon', 2)).toBe(1);
    expect(mistakes('hilton', 'hilton', 2)).toBe(0);
    expect(mistakes('hilton', 'sheraton', 2)).toBe(3);
});
