import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SelectBox } from '@/components/SelectBox';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { loadFlightPrices } from '@/services/flightPrices';
import { departureMonths, findCheapestTrips, FlightPrices, FlightTrip } from '@/utils/flightDays';
import { fromIsoDate, HolyCity, toIsoDate } from '@/utils/umrahTrip';
import type { CityOption } from '@/components/CityPickerModal';
import { FONT_SIZES, SPACING, Theme } from '@/theme';

const NIGHTS = { '3-6': [3, 6], '7-9': [7, 9], '10-13': [10, 13], '14-21': [14, 21] } as const;
type NightsKey = keyof typeof NIGHTS;

const ROUTES: Record<string, { outboundTo?: HolyCity; inboundFrom?: HolyCity }> = {
    any: {},
    MekkeMedine: { outboundTo: 'Mekke', inboundFrom: 'Medine' },
    MedineMekke: { outboundTo: 'Medine', inboundFrom: 'Mekke' },
    MekkeMekke: { outboundTo: 'Mekke', inboundFrom: 'Mekke' },
    MedineMedine: { outboundTo: 'Medine', inboundFrom: 'Medine' },
};
const ANY = 'any';

interface FlightDaysCardProps {
    cities: CityOption[];
    /** Airport code; empty until one is chosen. */
    airport: string;
    onChangeAirport: (city: CityOption) => void;
    onSelect: (trip: FlightTrip) => void;
    isSelected: (trip: FlightTrip) => boolean;
}

/** The cheapest days to fly, from the daily prices; tapping one fills the trip in. */
export const FlightDaysCard: React.FC<FlightDaysCardProps> = ({ cities, airport, onChangeAirport, onSelect, isSelected }) => {
    const { theme, common } = useTheme();
    const { t, i18n } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const from = airport || cities[0].code;
    const [nights, setNights] = useState<NightsKey>('7-9');
    const [route, setRoute] = useState(ANY);
    const [month, setMonth] = useState(ANY);
    const [loaded, setLoaded] = useState<{ from: string; prices: FlightPrices | null; failed?: boolean } | null>(null);

    useEffect(() => {
        let left = false;
        loadFlightPrices(from)
            .then(prices => { if (!left) setLoaded({ from, prices }); })
            .catch(() => { if (!left) setLoaded({ from, prices: null, failed: true }); });
        return () => { left = true; };
    }, [from]);

    const loading = loaded?.from !== from;
    const prices = loading ? null : loaded.prices;
    const today = toIsoDate(new Date());
    const months = useMemo(() => (prices ? departureMonths(prices, today) : []), [prices, today]);
    const chosenMonth = months.includes(month) ? month : ANY;
    const trips = useMemo(() => {
        if (!prices) return [];
        const [minNights, maxNights] = NIGHTS[nights];
        return findCheapestTrips(prices, { minNights, maxNights, month: chosenMonth === ANY ? undefined : chosenMonth, ...ROUTES[route] }, today);
    }, [prices, nights, route, chosenMonth, today]);

    const cityName = (city: HolyCity) => t(`umrahChecklistScreen.${city === 'Mekke' ? 'mekke' : 'medine'}`);
    const day = (iso: string) => fromIsoDate(iso)!.toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', weekday: 'short' });
    const routeLabel = (outboundTo?: HolyCity, inboundFrom?: HolyCity) => {
        if (!outboundTo || !inboundFrom) return t('flightDays.anyRoute');
        if (outboundTo === inboundFrom) return t('flightDays.onlyCity', { city: cityName(outboundTo) });
        return t('flightDays.route', { from: cityName(outboundTo), to: cityName(inboundFrom) });
    };

    const message = loaded?.failed ? t('flightDays.error') : !prices ? t('flightDays.noPrices') : t('flightDays.noTrips');

    return (
        <View style={[common.sectionCard, styles.card]}>
            <View style={styles.wishes}>
                <SelectBox
                    style={styles.wideWish}
                    options={cities.map(({ code, name }) => ({ value: code, label: name }))}
                    value={from}
                    onChange={code => onChangeAirport(cities.find(city => city.code === code)!)}
                />
                <SelectBox
                    style={styles.wideWish}
                    options={Object.entries(ROUTES).map(([key, { outboundTo, inboundFrom }]) => ({ value: key, label: routeLabel(outboundTo, inboundFrom) }))}
                    value={route}
                    onChange={setRoute}
                />
                <SelectBox
                    style={styles.wish}
                    options={(Object.keys(NIGHTS) as NightsKey[]).map(key => ({ value: key, label: t('flightDays.nights', { range: key.replace('-', '–') }) }))}
                    value={nights}
                    onChange={setNights}
                />
                <SelectBox
                    style={styles.wish}
                    options={[
                        { value: ANY, label: t('flightDays.anyMonth') },
                        ...months.map(key => ({
                            value: key,
                            label: fromIsoDate(`${key}-01`)!.toLocaleDateString(i18n.language, { month: 'long' }),
                        })),
                    ]}
                    value={chosenMonth}
                    onChange={setMonth}
                />
            </View>
            {loading ? (
                <ActivityIndicator color={theme.primary} style={styles.state} />
            ) : trips.length === 0 ? (
                <Text style={[common.smallText, styles.state]}>{message}</Text>
            ) : (
                <>
                    {trips.map((trip, i) => {
                        const selected = isSelected(trip);
                        return (
                            <TouchableOpacity
                                key={trip.outboundDate}
                                style={[styles.trip, i === 0 && styles.firstTrip]}
                                onPress={() => onSelect(trip)}
                                accessibilityRole="radio"
                                accessibilityState={{ checked: selected }}
                            >
                                <View style={[styles.mark, selected && styles.markSelected]} />
                                <View style={common.flex1}>
                                    <Text style={styles.days}>{day(trip.outboundDate)} – {day(trip.inboundDate)}</Text>
                                    <Text style={common.smallText}>
                                        {t('umrahChecklistScreen.nights', { count: trip.nights })}, {routeLabel(trip.outboundTo, trip.inboundFrom)}
                                    </Text>
                                </View>
                                <Text style={[styles.price, trip.price === trips[0].price && styles.priceBest]}>
                                    {trip.price.toLocaleString(i18n.language)} ₺
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                    <Text style={common.smallText}>
                        {t(prices!.direct ? 'flightDays.updatedDirect' : 'flightDays.updated', {
                            date: new Date(prices!.updated).toLocaleDateString(i18n.language, { day: 'numeric', month: 'long' }),
                        })}
                    </Text>
                </>
            )}
        </View>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    card: {
        gap: SPACING.sm,
        marginBottom: SPACING.lg,
        paddingHorizontal: SPACING.md,
    },
    wishes: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: SPACING.sm,
    },
    // Airport and route names are long: a line of their own on a phone
    wideWish: {
        flexBasis: 250,
        flexGrow: 1,
    },
    // Two to a line, or one where half a line would cut the text
    wish: {
        flexBasis: 150,
        flexGrow: 1,
    },
    state: {
        paddingVertical: SPACING.md,
        textAlign: 'center',
    },
    trip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        paddingVertical: SPACING.sm,
        borderTopWidth: 1,
        borderTopColor: theme.border,
    },
    firstTrip: {
        borderTopWidth: 0,
    },
    mark: {
        width: 14,
        height: 14,
        borderRadius: 7,
        borderWidth: 2,
        borderColor: theme.border,
    },
    markSelected: {
        borderColor: theme.accent,
        backgroundColor: theme.accent,
    },
    days: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        color: theme.text,
    },
    price: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        fontVariant: ['tabular-nums'],
        color: theme.text,
    },
    priceBest: {
        color: theme.success,
    },
});
