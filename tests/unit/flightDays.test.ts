import { departureMonths, findCheapestTrips, FlightPrices } from '@/utils/flightDays';

const prices: FlightPrices = {
    updated: '2027-01-01T00:00:00+00:00',
    direct: true,
    out: {
        jed: { '2027-01-05': 9000, '2027-01-10': 6000, '2027-02-01': 5000 },
        med: { '2027-01-10': 5500, '2026-12-20': 100 },
    },
    back: {
        jed: { '2027-01-18': 7000, '2027-02-09': 8000 },
        med: { '2027-01-17': 4000, '2027-01-12': 1000 },
    },
};
const today = '2027-01-01';
const week = { minNights: 7, maxNights: 9 };

describe('findCheapestTrips', () => {
    it('gives the cheapest pair of flights of every departure day, cheapest first', () => {
        expect(findCheapestTrips(prices, week, today)).toEqual([
            { outboundDate: '2027-01-10', inboundDate: '2027-01-17', outboundTo: 'Medine', inboundFrom: 'Medine', nights: 7, price: 9500 },
            { outboundDate: '2027-01-05', inboundDate: '2027-01-12', outboundTo: 'Mekke', inboundFrom: 'Medine', nights: 7, price: 10000 },
            { outboundDate: '2027-02-01', inboundDate: '2027-02-09', outboundTo: 'Mekke', inboundFrom: 'Mekke', nights: 8, price: 13000 },
        ]);
    });

    it('keeps to the route, month and length asked for', () => {
        const route = { outboundTo: 'Mekke', inboundFrom: 'Medine' } as const;
        expect(findCheapestTrips(prices, { ...week, ...route }, today).map(trip => [trip.outboundDate, trip.price])).toEqual([['2027-01-05', 10000], ['2027-01-10', 10000]]);
        expect(findCheapestTrips(prices, { ...week, month: '2027-02' }, today).map(trip => trip.outboundDate)).toEqual(['2027-02-01']);
        expect(findCheapestTrips(prices, { minNights: 2, maxNights: 2 }, today)[0].price).toBe(6500);
        expect(findCheapestTrips(prices, { minNights: 30, maxNights: 40 }, today)).toEqual([]);
    });

    it('leaves past days out', () => {
        expect(findCheapestTrips(prices, { minNights: 1, maxNights: 60 }, today).some(trip => trip.outboundDate < today)).toBe(false);
        expect(departureMonths(prices, today)).toEqual(['2027-01', '2027-02']);
    });
});
