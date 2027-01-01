import React, { useState, useEffect, useRef } from 'react';
import { View, Text, Linking, Platform, Alert } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from 'react-i18next';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BookHeart, ExternalLink, FileText, Footprints, HandHeart, Luggage, Smartphone, TrainFront } from 'lucide-react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { AppHeader } from '@/components/AppHeader';
import { FlightDaysCard } from '@/components/FlightDaysCard';
import { TravelPlannerCard } from '@/components/TravelPlannerCard';
import { ChecklistSection, ChecklistGroup, ChecklistLink, customKey } from '@/components/ChecklistSection';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { CityOption } from '@/components/CityPickerModal';
import {
    HolyCity, UmrahTripData, buildSkyscannerUrl, buildBookingUrl,
    HARAMAIN_TRAIN_URL, SAUDI_EVISA_URL, NUSUK_PLAY_URL, NUSUK_APP_STORE_URL, RIDE_APPS,
    fromIsoDate, toIsoDate,
} from '@/utils/umrahTrip';
import type { FlightTrip } from '@/utils/flightDays';
import { SPACING } from '@/theme';
import { guideTarget } from '@/services/guide';

const CHECKLIST_GROUPS: ChecklistGroup[] = [
    {
        key: 'documents',
        Icon: FileText,
        itemKeys: [
            'passportReady', 'visaObtained', 'meningitisVaccine', 'planeTicketPurchased', 'hotelBooked',
            'trainTicketPurchased', 'nusukReady', 'rawdahBooked', 'travelInsurance', 'documentCopies',
        ],
    },
    {
        key: 'worship',
        Icon: HandHeart,
        itemKeys: [
            'ihramReady', 'ihramBelt', 'tawafSocks', 'pocketPrayerMat', 'debtsSettled',
            'duaListPrepared', 'duaShareReady', 'zikirmatikReady', 'umrahGuideSaved',
        ],
    },
    {
        key: 'phoneMoney',
        Icon: Smartphone,
        itemKeys: [
            'phoneSimReady', 'roamingChecked', 'mapsDownloaded', 'quranOffline', 'hotelAddressSaved',
            'locationShared', 'rideAppsReady', 'powerBankReady', 'plugAdapter', 'currencyReady',
            'dovizEkstreReady',
        ],
    },
    {
        key: 'bag',
        Icon: Luggage,
        itemKeys: [
            'clothesReady', 'comfortableSandals', 'bagForHaram', 'personalMedications', 'hygieneKit',
            'unscentedCare', 'smallScissors', 'luggageSpace',
        ],
    },
];

const TURKISH_CITIES: CityOption[] = [
    { name: 'Ankara', code: 'esb' },
    { name: 'İstanbul (Yeni Havalimanı)', code: 'ist' },
    { name: 'İstanbul (Sabiha Gökçen)', code: 'saw' },
    { name: 'Kayseri', code: 'asr' },
];

const STORAGE_KEY = '@umrah_checklist';

const EMPTY_TRIP: UmrahTripData = {
    outboundFrom: '',
    outboundFromName: '',
    outboundTo: 'Mekke',
    outboundDate: null,
    inboundFrom: 'Mekke',
    inboundTo: '',
    inboundToName: '',
    inboundDate: null,
    transferDate: null,
    checklist: {},
    customItems: [],
};

interface UmrahChecklistScreenProps {
    onNavigate: () => void;
    navigation: any;
}

export const UmrahChecklistScreen: React.FC<UmrahChecklistScreenProps> = ({ onNavigate, navigation }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const [trip, setTrip] = useState<UmrahTripData>(EMPTY_TRIP);
    const [loaded, setLoaded] = useState(false);
    const reduceMotion = useReduceMotion();
    const scrollRef = useRef<ScrollView>(null);

    useEffect(() => {
        void (async () => {
            try {
                const stored = await AsyncStorage.getItem(STORAGE_KEY);
                if (!stored) return;
                const parsed = JSON.parse(stored);
                // Oldest format kept each item as its own boolean field
                const checklist: Record<string, boolean> = parsed.checklist || {};
                if (!parsed.checklist) {
                    ['ticketPurchased', 'visaObtained', 'ihramReady', 'clothesReady'].forEach((field) => {
                        if (parsed[field] === true) checklist[field] = true;
                    });
                }
                setTrip({
                    ...EMPTY_TRIP,
                    ...parsed,
                    outboundDate: parsed.outboundDate ? new Date(parsed.outboundDate) : null,
                    inboundDate: parsed.inboundDate ? new Date(parsed.inboundDate) : null,
                    transferDate: parsed.transferDate ? new Date(parsed.transferDate) : null,
                    checklist,
                    customItems: Array.isArray(parsed.customItems) ? parsed.customItems : [],
                });
            } catch (error) {
                console.error('Error loading checklist data:', error);
            } finally {
                setLoaded(true);
            }
        })();
    }, []);

    // A patch, or a function of the current trip so quick successive edits build on each other
    const update = (patch: Partial<UmrahTripData> | ((prev: UmrahTripData) => Partial<UmrahTripData>)) => {
        setTrip((prev) => {
            const next = { ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) };
            AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch((error) =>
                console.error('Error saving checklist data:', error),
            );
            return next;
        });
    };

    const openLink = async (url: string, label: string) => {
        try {
            if (await Linking.canOpenURL(url)) {
                await Linking.openURL(url);
            } else {
                Alert.alert(t('umrahChecklistScreen.linkOpenErrorTitle'), t('umrahChecklistScreen.linkOpenError', { label }));
            }
        } catch {
            Alert.alert(t('umrahChecklistScreen.linkOpenErrorTitle'), t('umrahChecklistScreen.linkOpenGenericError'));
        }
    };

    const openFlights = () => {
        const url = buildSkyscannerUrl(trip);
        if (url) void openLink(url, 'Skyscanner');
        else Alert.alert(t('umrahChecklistScreen.missingInfoTitle'), t('umrahChecklistScreen.missingInfoMessage'));
    };

    const selectFlightDays = ({ outboundDate, inboundDate, outboundTo, inboundFrom }: FlightTrip) =>
        update(prev => {
            const home = TURKISH_CITIES.find(city => city.code === prev.outboundFrom) ?? TURKISH_CITIES[0];
            return {
                outboundFrom: home.code, outboundFromName: home.name, inboundTo: home.code, inboundToName: home.name,
                outboundTo, inboundFrom, outboundDate: fromIsoDate(outboundDate), inboundDate: fromIsoDate(inboundDate),
                // The old transfer day may fall outside the new dates
                transferDate: null,
            };
        });

    const isFlightDaysSelected = (days: FlightTrip) =>
        toIsoDate(trip.outboundDate) === days.outboundDate && toIsoDate(trip.inboundDate) === days.inboundDate
        && trip.outboundTo === days.outboundTo && trip.inboundFrom === days.inboundFrom;

    const openHotel = (city: HolyCity, checkin: Date, checkout: Date) =>
        openLink(buildBookingUrl(city, checkin, checkout), 'Booking.com');

    const toggleItem = (key: string) =>
        update((prev) => ({ checklist: { ...prev.checklist, [key]: !prev.checklist[key] } }));

    const addCustom = (text: string) =>
        update((prev) => ({ customItems: [...prev.customItems, { id: Date.now().toString(36), text }] }));

    const removeCustom = (id: string) =>
        update((prev) => {
            const checklist = { ...prev.checklist };
            delete checklist[customKey(id)];
            return { customItems: prev.customItems.filter((c) => c.id !== id), checklist };
        });

    const showGroup = (group: View) => {
        const scroll = scrollRef.current;
        // In React Native and react-native-web alike, but missing from the types
        const content: View | null = (scroll as any)?.getInnerViewRef();
        if (!scroll || !content) return;
        group.measureLayout(content, (_x, y) => scroll.scrollTo({ y: y - SPACING.sm, animated: !reduceMotion }));
    };

    const linkIcon = <ExternalLink size={16} color={theme.iconPrimary} />;

    const renderLinks = (key: string) => {
        switch (key) {
            case 'visaObtained':
                return <ChecklistLink label={t('umrahChecklistScreen.eVisaLabel')} icon={linkIcon} onPress={() => openLink(SAUDI_EVISA_URL, t('umrahChecklistScreen.eVisaLabel'))} url={SAUDI_EVISA_URL} />;
            case 'trainTicketPurchased':
                return (
                    <ChecklistLink
                        label={t('umrahChecklistScreen.trainLabel')}
                        icon={<TrainFront size={16} color={theme.iconPrimary} />}
                        url={HARAMAIN_TRAIN_URL}
                        onPress={() => openLink(HARAMAIN_TRAIN_URL, t('umrahChecklistScreen.trainLabel'))}
                    />
                );
            case 'duaListPrepared':
            case 'duaShareReady':
                return (
                    <ChecklistLink
                        label={t('screenTitles.duaList')}
                        icon={<BookHeart size={16} color={theme.iconPrimary} />}
                        onPress={() => navigation.navigate('DuaList')}
                    />
                );
            case 'umrahGuideSaved':
                return (
                    <ChecklistLink
                        label={t('screenTitles.umrahGuide')}
                        icon={<Footprints size={16} color={theme.iconPrimary} />}
                        onPress={() => navigation.navigate('UmrahGuide')}
                    />
                );
            case 'rideAppsReady': {
                const apple = Platform.OS === 'ios' || (Platform.OS === 'web' && /iPhone|iPad|Macintosh/.test(navigator.userAgent));
                return (
                    <>
                        {RIDE_APPS.map(({ name, play, appStore }) => (
                            <ChecklistLink key={name} label={name} icon={linkIcon} onPress={() => openLink(apple ? appStore : play, name)} url={apple ? appStore : play} />
                        ))}
                    </>
                );
            }
            case 'nusukReady': {
                const play = (
                    <ChecklistLink
                        key="play"
                        label={t('umrahChecklistScreen.googlePlay')}
                        icon={<Ionicons name="logo-google-playstore" size={16} color={theme.iconPrimary} />}
                        url={NUSUK_PLAY_URL} onPress={() => openLink(NUSUK_PLAY_URL, t('umrahChecklistScreen.nusukGooglePlay'))}
                    />
                );
                const appStore = (
                    <ChecklistLink
                        key="ios"
                        label={t('umrahChecklistScreen.appStore')}
                        icon={<Ionicons name="logo-apple-appstore" size={16} color={theme.iconPrimary} />}
                        url={NUSUK_APP_STORE_URL} onPress={() => openLink(NUSUK_APP_STORE_URL, t('umrahChecklistScreen.nusukAppStore'))}
                    />
                );
                if (Platform.OS === 'android') return play;
                if (Platform.OS === 'ios') return appStore;
                return <>{play}{appStore}</>;
            }
            default:
                return null;
        }
    };

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('screenTitles.umrahChecklist')}
                showBackButton={true}
                onBackPress={onNavigate}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />

            <ScrollView keepPlace="visit" ref={scrollRef} style={common.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                <Text style={[common.groupLabel, { marginTop: SPACING.sm }]}>{t('flightDays.title')}</Text>
                <View ref={guideTarget('umrah-checklist-flights')} collapsable={false}>
                    <FlightDaysCard
                        cities={TURKISH_CITIES}
                        airport={trip.outboundFrom}
                        onChangeAirport={({ code, name }) => update({ outboundFrom: code, outboundFromName: name })}
                        onSelect={selectFlightDays}
                        isSelected={isFlightDaysSelected}
                    />
                </View>

                <Text style={common.groupLabel}>{t('umrahChecklistScreen.travelPlan')}</Text>
                <View ref={guideTarget('umrah-checklist-trip')} collapsable={false}>
                    <TravelPlannerCard
                        trip={trip}
                        cities={TURKISH_CITIES}
                        onChange={update}
                        onOpenFlights={openFlights}
                        onOpenHotel={openHotel}
                        onOpenTrain={() => openLink(HARAMAIN_TRAIN_URL, t('umrahChecklistScreen.trainLabel'))}
                    />
                </View>

                {loaded && (
                    <ChecklistSection
                        groups={CHECKLIST_GROUPS}
                        checklist={trip.checklist}
                        customItems={trip.customItems}
                        onToggleItem={toggleItem}
                        onAddCustom={addCustom}
                        onRemoveCustom={removeCustom}
                        onShowGroup={showGroup}
                        renderLinks={renderLinks}
                    />
                )}

                <View style={{ height: SPACING.xl }} />
            </ScrollView>
        </SafeAreaView>
    );
};
