import { Platform } from 'react-native';

export type MosqueCoordSource = 'osm' | 'overture' | 'osm-yakın' | 'mahalle' | 'ilçe';

export interface Mosque {
    province: string;
    district: string;
    name: string;
    address: string;
    lat: number | null;
    lon: number | null;
    coordSource: MosqueCoordSource | null;
    osmId?: string;
}

const DATA_URL = Platform.OS === 'web' ? '/mosque-data/mosques.json' : 'https://kuran360.com/mosque-data/mosques.json';

let cache: Promise<Mosque[]> | null = null;

/** Diyanet's mosque list with coordinates; ~3.7 MB gzipped, so it is fetched once per session. */
export const loadMosques = (): Promise<Mosque[]> => {
    if (!cache) {
        cache = fetch(DATA_URL)
            .then(res => {
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                return res.json() as Promise<Mosque[]>;
            })
            .catch(e => {
                cache = null;
                throw e;
            });
    }
    return cache;
};

export const mosqueMapUrl = (m: Mosque) =>
    m.lat == null ? null : `https://www.google.com/maps/search/?api=1&query=${m.lat},${m.lon}`;
