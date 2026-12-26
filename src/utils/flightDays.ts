import { compareText } from '@/utils/compareText';
import { HolyCity, fromIsoDate, nightsBetween } from '@/utils/umrahTrip';

type DayPrices = Record<string, number>;

/** Cheapest one-way price of every day, in liras (server/flight-prices). */
export interface FlightPrices {
    updated: string;
    /** Only direct flights were looked up. */
    direct: boolean;
    out: Record<'jed' | 'med', DayPrices>;
    back: Record<'jed' | 'med', DayPrices>;
}

export interface FlightTrip {
    outboundDate: string;
    inboundDate: string;
    /** Landing city and the city of the flight home; Mecca goes through Jeddah. */
    outboundTo: HolyCity;
    inboundFrom: HolyCity;
    nights: number;
    price: number;
}

export interface TripWishes {
    minNights: number;
    maxNights: number;
    /** YYYY-MM of the departure; any when empty */
    month?: string;
    outboundTo?: HolyCity;
    inboundFrom?: HolyCity;
}

const HOLY_CITIES: [HolyCity, 'jed' | 'med'][] = [['Mekke', 'jed'], ['Medine', 'med']];

/** The cheapest trips, one per departure day, cheapest first. */
export const findCheapestTrips = (prices: FlightPrices, wishes: TripWishes, today: string, limit = 6): FlightTrip[] => {
    const bestOfDay = new Map<string, FlightTrip>();
    for (const [outboundTo, landing] of HOLY_CITIES) {
        if (wishes.outboundTo && wishes.outboundTo !== outboundTo) continue;
        for (const [outboundDate, outPrice] of Object.entries(prices.out[landing] ?? {})) {
            if (outboundDate <= today || (wishes.month && !outboundDate.startsWith(wishes.month))) continue;
            for (const [inboundFrom, leaving] of HOLY_CITIES) {
                if (wishes.inboundFrom && wishes.inboundFrom !== inboundFrom) continue;
                for (const [inboundDate, backPrice] of Object.entries(prices.back[leaving] ?? {})) {
                    const nights = nightsBetween(fromIsoDate(outboundDate), fromIsoDate(inboundDate));
                    if (nights === null || nights < wishes.minNights || nights > wishes.maxNights) continue;
                    const price = outPrice + backPrice;
                    const best = bestOfDay.get(outboundDate);
                    if (!best || price < best.price) {
                        bestOfDay.set(outboundDate, { outboundDate, inboundDate, outboundTo, inboundFrom, nights, price });
                    }
                }
            }
        }
    }
    return [...bestOfDay.values()]
        .sort((a, b) => a.price - b.price || a.outboundDate.localeCompare(b.outboundDate))
        .slice(0, limit);
};

/** Months (YYYY-MM) with a departure still to come. */
export const departureMonths = (prices: FlightPrices, today: string): string[] =>
    [...new Set(Object.values(prices.out).flatMap(days => Object.keys(days)).filter(day => day > today).map(day => day.slice(0, 7)))].sort(compareText);
