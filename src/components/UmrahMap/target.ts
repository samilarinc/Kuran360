import type { TFunction } from 'i18next';
import type { MapPoint } from '@/components/LeafletMap/types';
import type { SavedHotel } from '@/services/savedHotel';
import { MapPlace, nameIn } from '@/utils/mapPlaces';

/** A place the user chose: one of the map's, their hotel, or a point they pressed on */
export interface Target extends MapPoint {
    name: string;
    /** Lines under the name: what it is, and its Arabic name as on the sign */
    details: string[];
    phone?: string;
    /** Somewhere one may be staying */
    lodging: boolean;
    /** The user's saved hotel */
    saved?: boolean;
}

export const placeName = (place: MapPlace, t: TFunction, language: string): string => {
    const name = nameIn(place, language);
    if (name) return name;
    if (place.kind === 'gate' && place.ref) return t('umrahMap.gate', { number: place.ref });
    const kind = t(`umrahMap.kinds.${place.kind}`);
    return place.sex ? `${kind} (${t(place.sex === 'f' ? 'umrahMap.women' : 'umrahMap.men')})` : kind;
};

/** What stands under a place's name, without repeating it */
export const placeDetails = (place: MapPlace, t: TFunction, language: string): string[] => {
    const name = placeName(place, t, language);
    const kind = t(`umrahMap.kinds.${place.kind}`);
    const what = place.kind === 'gate' && place.ref ? t('umrahMap.gate', { number: place.ref }) : kind;
    return [what, place.ar].filter(line => line && !name.startsWith(line));
};

export const targetOfPlace = (place: MapPlace, t: TFunction, language: string): Target => ({
    lat: place.lat,
    lng: place.lng,
    name: placeName(place, t, language),
    details: placeDetails(place, t, language),
    phone: place.phone,
    lodging: place.kind === 'hotel' || place.kind === 'camp',
});

export const targetOfPoint = (point: MapPoint, t: TFunction): Target => ({ ...point, name: t('umrahMap.point'), details: [], lodging: true });

export const targetOfHotel = (hotel: SavedHotel, t: TFunction): Target => ({
    lat: hotel.lat,
    lng: hotel.lng,
    name: hotel.name || t('umrahMap.hotel.mine'),
    details: hotel.name ? [t('umrahMap.hotel.mine')] : [],
    lodging: true,
    saved: true,
});
