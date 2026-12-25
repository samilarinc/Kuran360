import { Platform } from 'react-native';
import type { FlightPrices } from '@/utils/flightDays';

const DATA_URL = Platform.OS === 'web' ? '/flights/' : 'https://kuran360.com/flights/';

/** Prices from a home airport, refreshed daily on the server; null while there are none for it. */
export const loadFlightPrices = async (airport: string): Promise<FlightPrices | null> => {
    const response = await fetch(`${DATA_URL}${airport}.json`);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    // A site without the file may answer with its own page
    if (!response.headers.get('content-type')?.includes('json')) return null;
    return response.json();
};
