import { useEffect, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MapRegionId } from '@/services/mapPacks';

/** The hotel the map leads back to. It stays on the device. */
export interface SavedHotel {
    region: MapRegionId;
    /** Empty when only the position was saved */
    name: string;
    lat: number;
    lng: number;
}

const STORAGE_KEY = 'umrahHotel.v1';

let hotel: SavedHotel | null | undefined;
const listeners = new Set<() => void>();
const set = (next: SavedHotel | null) => {
    hotel = next;
    listeners.forEach(listener => listener());
};
const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};

let loading: Promise<void> | null = null;
const load = () => {
    loading ??= AsyncStorage.getItem(STORAGE_KEY)
        .then(text => { if (hotel === undefined) set(text ? JSON.parse(text) : null); })
        .catch(() => { if (hotel === undefined) set(null); });
};

export const saveHotel = async (next: SavedHotel): Promise<void> => {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    set(next);
};

export const removeHotel = async (): Promise<void> => {
    await AsyncStorage.removeItem(STORAGE_KEY);
    set(null);
};

/** Undefined until the device's storage was read, null when none is saved */
export const useSavedHotel = (): SavedHotel | null | undefined => {
    useEffect(load, []);
    return useSyncExternalStore(subscribe, () => hotel, () => hotel);
};
