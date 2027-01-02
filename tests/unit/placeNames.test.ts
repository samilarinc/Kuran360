import districts from '@/data/districts.json';
import locations from '@/data/locations.json';
import { formatLocationName, placeNames } from '@/utils/placeNames';
import { foldForSearch } from '@/utils/searchFold';

const fold = (name: string) => foldForSearch(name).replace(/[^a-z0-9]/g, '');

describe('the names of the places in Türkiye', () => {
    it('are written with Turkish letters, whatever the settings know the place by', () => {
        expect(formatLocationName({ cityName: 'Istanbul', districtName: null })).toBe('İstanbul');
        expect(formatLocationName({ cityName: 'Adana', districtName: 'Aladag' })).toBe('Adana, Aladağ');
        expect(formatLocationName({ cityName: 'Van', districtName: 'Edremit-v', country: 'TR' })).toBe('Van, Edremit');
        expect(formatLocationName({ cityName: 'Zonguldak', districtName: 'Karadeniz-eregli' })).toBe('Zonguldak, Karadeniz Ereğli');
    });

    it('leave the world\'s places alone', () => {
        expect(placeNames({ cityName: 'Mus', districtName: null, country: 'FR' })).toEqual({ province: 'Mus', district: null });
        expect(formatLocationName({ cityName: 'Springfield', districtName: 'Ohio', country: 'US' })).toBe('Springfield, Ohio');
    });

    it('are the old ones but for the letters, and for five the old list has misspelt or shortened', () => {
        const others = locations
            .filter(({ cityName, districtName, province, district }) =>
                fold(cityName) !== fold(province) || fold((districtName ?? '').replace(/-[a-z]$/, '')) !== fold(district ?? ''))
            .map(({ district }) => district);
        expect(others.sort()).toEqual(['Altınyayla', 'Doğubayazıt', 'Güzelbahçe', 'Marmaraereğlisi', 'Yayladağı'].sort());
    });

    it('with districts.json make the 973 districts', () => {
        const provinces = locations.filter(({ districtName }) => !districtName);
        expect(provinces).toHaveLength(81);
        const listed = [
            ...locations.filter(({ district }) => district).map(({ province, district }) => `${province} ${district}`),
            ...Object.entries(districts).flatMap(([id, names]) => names.map(name => `${locations.find(place => place.id === id)!.province} ${name}`)),
        ];
        expect(new Set(listed).size).toBe(listed.length);
        // The other 51 have their province's name
        expect(listed).toHaveLength(973 - 51);
    });
});
