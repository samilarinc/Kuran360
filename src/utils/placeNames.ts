import locations from '@/data/locations.json';

interface NamedPlace {
    cityName: string;
    districtName?: string | null;
    country?: string;
}

const key = (cityName: string, districtName?: string | null) => `${cityName}|${districtName ?? ''}`;
let properNames: Map<string, { province: string; district: string | null }> | undefined;

/**
 * The place's names as people write them. In Türkiye `cityName` and `districtName` have no Turkish letters ("Mugla",
 * "Edremit-v"): saved settings and older app versions know the places by them, so they stay as they are.
 */
export const placeNames = ({ cityName, districtName, country = 'TR' }: NamedPlace) => {
    properNames ??= new Map(locations.map(({ province, district, ...place }) => [key(place.cityName, place.districtName), { province, district }]));
    return (country === 'TR' && properNames.get(key(cityName, districtName))) || { province: cityName, district: districtName || null };
};

/** "İstanbul, Şile" */
export const formatLocationName = (location: NamedPlace) => {
    const { province, district } = placeNames(location);
    return district ? `${province}, ${district}` : province;
};
