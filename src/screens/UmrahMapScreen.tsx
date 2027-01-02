import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Keyboard, Linking, Platform, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { House, LocateFixed, Navigation, Phone, Search, Trash2 } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { LeafletMap, MapFit, MapMarker, MapPoint, MapRoute } from '@/components/LeafletMap';
import { LoadingView } from '@/components/LoadingView';
import { LocateButton } from '@/components/LocateButton';
import { RuledChoice } from '@/components/RuledChoice';
import { ScrollView } from '@/components/Scrollable';
import { SearchInput } from '@/components/SearchInput';
import { DownloadPane } from '@/components/UmrahMap/DownloadPane';
import { FollowPanel } from '@/components/UmrahMap/FollowPanel';
import { PanelHead } from '@/components/UmrahMap/PanelHead';
import { PlaceList } from '@/components/UmrahMap/PlaceList';
import { RoutePanel } from '@/components/UmrahMap/RoutePanel';
import { Target, targetOfHotel, targetOfPlace, targetOfPoint } from '@/components/UmrahMap/target';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { usePosition } from '@/hooks/usePosition';
import { loadMapGraph, loadMapPlaces, MAP_REGIONS, MapRegionId, useMapPacks } from '@/services/mapPacks';
import { distanceM, formatDistance } from '@/services/places';
import { removeHotel, SavedHotel, saveHotel, useSavedHotel } from '@/services/savedHotel';
import { RADIUS, SPACING, Theme } from '@/theme';
import { indexPlaces, MapPlace, PlaceIndex } from '@/utils/mapPlaces';
import { Fix, Following, followRoute } from '@/utils/routeFollowing';
import { findRoute, ON_STREET_METRES, Route, TravelMode } from '@/utils/routing';

const REGION_KEY = 'umrahMap.region';
const KEEP_AWAKE_TAG = 'umrah-map';
/** From here the panel stands beside the map instead of under it */
const WIDE_FROM = 900;
/** As far from a city's mosque as its map reaches, Jeddah's airport included */
const REGION_REACH_M = 90_000;
/** A position rougher than this is worth a word */
const WEAK_ACCURACY_M = 40;
/** A hotel is saved from the phone's position only when that is at least this good */
const HOTEL_ACCURACY_M = 50;
const FEW_STAIRS_KEY = 'umrahMap.fewStairs';
const NOTICE_MS = 5_000;
const ZOOMS = { region: 15, place: 17, user: 17, foot: 18, car: 16 };

const centerOf = (region: MapRegionId) => MAP_REGIONS.find(({ id }) => id === region)!.center;
const isNear = (region: MapRegionId, point: MapPoint) => distanceM(centerOf(region), point) < REGION_REACH_M;

type Stage =
    | { at: 'browse' }
    /** Choosing how to save the hotel */
    | { at: 'hotel' }
    /** Pointing at the hotel on the map, as the position is too rough */
    | { at: 'mark'; target: Target | null }
    | { at: 'place'; target: Target }
    | { at: 'route'; target: Target };

const BROWSE: Stage = { at: 'browse' };

interface UmrahMapScreenProps {
    navigation: any;
    /** Opened by a "back to my hotel" button: lead there at once */
    params?: { toHotel?: boolean };
}

/** The downloaded maps of Mecca and Medina: search, directions on foot or by car, and the way back to the hotel, all without internet */
export const UmrahMapScreen: React.FC<UmrahMapScreenProps> = ({ navigation, params }) => {
    const { t, i18n } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const wide = useWindowDimensions().width >= WIDE_FROM;
    const insets = useSafeAreaInsets();
    const { installed, offered } = useMapPacks(true);
    const hotel = useSavedHotel();
    const { fix, state: positionState, start: startPosition, precise: precisePosition } = usePosition();

    const [region, setRegion] = useState<MapRegionId>('mecca');
    /** Set once the user (or their hotel) decided on a city, so that the position no longer does */
    const regionChosen = useRef(false);
    const [stage, showStage] = useState<Stage>(BROWSE);
    /** The stage as of now, for answers that come after a wait: the user may have gone on to something else */
    const stageNow = useRef(stage);
    const setStage = useCallback((next: Stage) => {
        stageNow.current = next;
        showStage(next);
    }, []);
    const [mode, setMode] = useState<TravelMode>('foot');
    const [fewStairs, setFewStairs] = useState(false);
    const [route, setRoute] = useState<Route | 'none' | null>(null);
    const [followed, setFollowed] = useState(false);
    const [following, setFollowing] = useState<Following | null>(null);
    const [notice, setNotice] = useState('');
    const [searching, setSearching] = useState(false);
    const [query, setQuery] = useState('');
    /** Typing stays smooth while the thousands of places are gone through */
    const searched = useDeferredValue(query);
    const [places, setPlaces] = useState<{ region: MapRegionId; list: MapPlace[]; index: PlaceIndex } | null>(null);
    const [failed, setFailed] = useState(false);
    const [view, setView] = useState({ center: centerOf('mecca') as MapPoint, zoom: ZOOMS.region, turn: 0 });
    const [fit, setFit] = useState<MapFit | undefined>();
    /** The user moved the map while being followed: leave it there until they ask for their position */
    const [loose, setLoose] = useState(false);

    const pack = installed?.[region];
    const here = fix && isNear(region, fix) ? fix : null;
    const near = here ?? centerOf(region);
    const show = useCallback((center: MapPoint, zoom: number) => setView(({ turn }) => ({ center, zoom, turn: turn + 1 })), []);

    /* ---------------------------------------------------------------- the city */

    const openRegion = useCallback((next: MapRegionId) => {
        setRegion(next);
        setStage(BROWSE);
        setFollowed(false);
        setFailed(false);
        show(centerOf(next), ZOOMS.region);
        AsyncStorage.setItem(REGION_KEY, next).catch(() => { });
    }, [show, setStage]);
    const chooseRegion = (next: MapRegionId) => {
        regionChosen.current = true;
        openRegion(next);
    };

    useEffect(() => {
        AsyncStorage.getItem(REGION_KEY).then(saved => {
            if (!regionChosen.current && MAP_REGIONS.some(({ id }) => id === saved)) openRegion(saved as MapRegionId);
        }).catch(() => { });
        AsyncStorage.getItem(FEW_STAIRS_KEY).then(saved => setFewStairs(saved === '1')).catch(() => { });
    }, [openRegion]);

    // Standing in the other city opens its map
    useEffect(() => {
        if (!fix || regionChosen.current) return;
        regionChosen.current = true;
        const there = MAP_REGIONS.find(({ id }) => isNear(id, fix));
        if (there && there.id !== region) openRegion(there.id);
    }, [fix, region, openRegion]);

    const version = pack?.version;
    useEffect(() => {
        if (!version) return;
        let gone = false;
        setFailed(false);
        // Both languages: one may look for "gate" on a Turkish phone
        const label = (kind: MapPlace['kind']) => ['tr', 'en'].map(lng => t(`umrahMap.kinds.${kind}`, { lng }));
        loadMapPlaces(region).then(list => {
            if (!gone) setPlaces({ region, list, index: indexPlaces(list, label) });
        }).catch(error => {
            console.error('Error reading the map places:', error);
            if (!gone) setFailed(true);
        });
        return () => { gone = true; };
    }, [version, region, t]);

    /* ---------------------------------------------------------------- the way there */

    /** Counts the questions for a route, so that the answer to one nobody waits for any more is dropped */
    const asked = useRef(0);
    const calculate = useCallback(async (from: MapPoint, target: MapPoint, by: TravelMode, avoidSteps: boolean): Promise<Route | null> => {
        const turn = ++asked.current;
        try {
            const graph = await loadMapGraph(region);
            // Lets the screen draw before the search takes the thread, which is up to half a second by car
            await new Promise(resolve => setTimeout(resolve, 30));
            if (turn !== asked.current) return null;
            const found = findRoute(graph, from, target, by, { avoidSteps });
            setRoute(found ?? 'none');
            return found;
        } catch (error) {
            console.error('Error finding the route:', error);
            if (turn === asked.current) setRoute('none');
            return null;
        }
    }, [region]);

    const fitRoute = useCallback((found: Route) => {
        const lats = found.points.map(p => p.lat), lngs = found.points.map(p => p.lng);
        const points = [{ lat: Math.min(...lats), lng: Math.min(...lngs) }, { lat: Math.max(...lats), lng: Math.max(...lngs) }];
        setFit(current => ({ points, maxZoom: ZOOMS.place, turn: (current?.turn ?? 0) + 1, duration: 0.6 }));
    }, []);

    const openRoute = useCallback(async (target: Target, by: TravelMode, from: MapPoint, avoidSteps: boolean) => {
        const opened: Stage = { at: 'route', target };
        setStage(opened);
        setFollowed(false);
        setMode(by);
        setRoute(null);
        const found = await calculate(from, target, by, avoidSteps);
        if (stageNow.current !== opened) return null;
        if (found) fitRoute(found);
        return found;
    }, [calculate, fitRoute, setStage]);

    const follow = useCallback((by: TravelMode, at: MapPoint) => {
        setFollowing(null);
        setFollowed(true);
        setLoose(false);
        setNotice('');
        setFit(undefined);
        show(at, ZOOMS[by]);
    }, [show]);

    /** The user's position when it can be had, else the city's mosque */
    const startingPoint = async (): Promise<Fix | null> => {
        const found = fix ?? await startPosition();
        return found && isNear(region, found) ? found : null;
    };

    /** The route to a place from where the user stands; null when they turned to something else while that was looked for */
    const directions = async (target: Target, by: TravelMode) => {
        const opened: Stage = { at: 'route', target };
        setStage(opened);
        setMode(by);
        setRoute(null);
        const from = await startingPoint();
        return stageNow.current === opened ? { from, found: await openRoute(target, by, from ?? centerOf(region), fewStairs) } : null;
    };

    const leadToHotel = async (to: SavedHotel) => {
        regionChosen.current = true;
        if (to.region !== region) {
            // Its map has to be open first: the effect below goes on from there
            openRegion(to.region);
            setPendingHotel(true);
            return;
        }
        const way = await directions(targetOfHotel(to, t), 'foot');
        if (way?.found && way.from) follow('foot', way.from);
    };
    const [pendingHotel, setPendingHotel] = useState(!!params?.toHotel);
    useEffect(() => {
        if (!pendingHotel || !hotel || !installed) return;
        setPendingHotel(false);
        if (installed[hotel.region]) void leadToHotel(hotel);
        else if (hotel.region !== region) chooseRegion(hotel.region);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pendingHotel, hotel, installed, region]);

    const followingRef = useRef<Following | null>(null);
    followingRef.current = following;
    useEffect(() => {
        if (!followed || !fix || stage.at !== 'route' || !route || route === 'none') return;
        const next = followRoute(route, stage.target, fix, followingRef.current, distanceM);
        if (!next.lost) {
            setFollowing(next);
            return;
        }
        // The old route stays on the map until there is a better one
        setFollowing({ ...next, offSince: null, lost: false });
        const turn = ++asked.current;
        void loadMapGraph(region).then(graph => {
            if (turn !== asked.current) return;
            const found = findRoute(graph, fix, stage.target, route.mode, { avoidSteps: fewStairs });
            if (!found) return;
            setRoute(found);
            setFollowing(null);
            setNotice(t('umrahMap.rerouted'));
        }).catch(() => { });
        // Only a new position moves things on
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [fix, followed]);

    useEffect(() => {
        if (followed && fix && !loose) setView(current => ({ ...current, center: { lat: fix.lat, lng: fix.lng } }));
    }, [followed, fix, loose]);

    useEffect(() => {
        if (!notice) return;
        const timer = setTimeout(() => setNotice(''), NOTICE_MS);
        return () => clearTimeout(timer);
    }, [notice]);

    const arrived = !!following?.arrived;
    const awake = followed && !arrived;
    useEffect(() => {
        if (!awake) return;
        // Browsers without a wake lock refuse
        const active = activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => { });
        return () => { void active.then(() => deactivateKeepAwake(KEEP_AWAKE_TAG)).catch(() => { }); };
    }, [awake]);

    /* ---------------------------------------------------------------- moving about */

    const choose = useCallback((target: Target) => {
        Keyboard.dismiss();
        setSearching(false);
        setQuery('');
        setStage({ at: 'place', target });
        show(target, ZOOMS.place);
    }, [show, setStage]);

    const closeSearch = () => {
        Keyboard.dismiss();
        setSearching(false);
        setQuery('');
    };
    const stopFollowing = () => {
        asked.current++;
        setFollowed(false);
        setFollowing(null);
        if (arrived) setStage(BROWSE);
        else if (route && route !== 'none') fitRoute(route);
    };

    /** One step back within the screen; false when there is none */
    const stepBack = (): boolean => {
        if (searching) closeSearch();
        else if (followed) stopFollowing();
        else if (stage.at === 'route' && !stage.target.saved) setStage({ at: 'place', target: stage.target });
        else if (stage.at !== 'browse') setStage(BROWSE);
        else return false;
        return true;
    };
    const stepBackRef = useRef(stepBack);
    stepBackRef.current = stepBack;
    useEffect(() => {
        if (Platform.OS === 'web') {
            const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') stepBackRef.current(); };
            window.addEventListener('keydown', onKey);
            return () => window.removeEventListener('keydown', onKey);
        }
        const back = BackHandler.addEventListener('hardwareBackPress', () => stepBackRef.current());
        return () => back.remove();
    }, []);

    const onTap = (point: MapPoint, ids: number[]) => {
        if (stage.at === 'mark') {
            const hotels = places?.region === region ? ids.map(id => places.list[id]).filter(place => place?.kind === 'hotel') : [];
            setStage({ at: 'mark', target: hotels.length ? targetOfPlace(hotels[0], t, i18n.language) : targetOfPoint(point, t) });
            return;
        }
        if (stage.at === 'route' || places?.region !== region) return;
        const nearest = ids.map(id => places.list[id]).filter(Boolean).sort((a, b) => distanceM(point, a) - distanceM(point, b))[0];
        if (nearest) setStage({ at: 'place', target: targetOfPlace(nearest, t, i18n.language) });
        else setStage(BROWSE);
    };
    const onHold = (point: MapPoint) => {
        if (stage.at !== 'route') setStage({ at: stage.at === 'mark' ? 'mark' : 'place', target: targetOfPoint(point, t) });
    };

    const locate = async () => {
        const found = await startPosition();
        if (!found) return false;
        setLoose(false);
        if (!isNear(region, found)) {
            const there = MAP_REGIONS.find(({ id }) => isNear(id, found));
            if (there) chooseRegion(there.id);
        }
        show(found, followed ? ZOOMS[mode] : ZOOMS.user);
        return true;
    };

    /* ---------------------------------------------------------------- the hotel */

    const [saving, setSaving] = useState(false);
    const keepHotel = async (at: MapPoint, name: string) => {
        const next: SavedHotel = { region, name, lat: at.lat, lng: at.lng };
        await saveHotel(next).catch(error => console.error('Error saving the hotel:', error));
        setStage(BROWSE);
        setNotice(t('umrahMap.hotel.saved'));
    };
    const keepHere = async () => {
        setSaving(true);
        const found = await precisePosition(HOTEL_ACCURACY_M);
        setSaving(false);
        if (stageNow.current.at !== 'hotel') return;
        if (!found) {
            setStage({ at: 'mark', target: null });
            if (here) show(here, ZOOMS.place);
        } else if (isNear(region, found)) await keepHotel(found, '');
        else setNotice(t('umrahMap.outside'));
    };

    /* ---------------------------------------------------------------- what is on the map */

    const target = stage.at === 'browse' || stage.at === 'hotel' ? null : stage.target;
    const markers = useMemo((): MapMarker[] => {
        const mine = hotel?.region === region && !target?.saved ? [{ id: 'hotel', lat: hotel.lat, lng: hotel.lng, label: t('umrahMap.hotel.mine') }] : [];
        return target ? [...mine, { id: 'target', lat: target.lat, lng: target.lng, label: target.name, selected: true }] : mine;
    }, [hotel, region, target, t]);

    const shownRoute = stage.at === 'route' && route && route !== 'none' ? route : null;
    const line = useMemo((): MapRoute | null => {
        if (!shownRoute || !target) return null;
        const { from, points, startGap } = shownRoute;
        const gaps: MapRoute['gaps'] = [[points[points.length - 1], { lat: target.lat, lng: target.lng }]];
        if (startGap > ON_STREET_METRES) gaps.push([from, points[0]]);
        return { points, gaps };
    }, [shownRoute, target]);

    /* ---------------------------------------------------------------- the panel */

    const positionText = positionState === 'refused' || positionState === 'blocked' ? t('umrahMap.position.refused')
        : positionState === 'missing' ? t('umrahMap.position.missing')
            : positionState === 'lost' ? t('umrahMap.position.lost')
                : here && here.accuracy > WEAK_ACCURACY_M ? t('umrahMap.position.weak', { metres: Math.round(here.accuracy / 10) * 10 })
                    : '';
    const positionNotice = (positionState === 'refused' || positionState === 'blocked') ? (
        <View style={styles.notice}>
            <Text style={[common.smallText, common.flex1]}>{positionText}</Text>
            {/* A browser that refused doesn't ask again: only its own settings change that */}
            {Platform.OS !== 'web' && (
                <TouchableOpacity
                    style={styles.noticeAction}
                    onPress={() => (positionState === 'blocked' ? Linking.openSettings() : startPosition())}
                    accessibilityRole="button"
                >
                    <Text style={styles.noticeActionText}>{t(positionState === 'blocked' ? 'umrahMap.position.settings' : 'umrahMap.position.allow')}</Text>
                </TouchableOpacity>
            )}
        </View>
    ) : positionText ? <Text style={common.smallText} accessibilityLiveRegion="polite">{positionText}</Text> : null;

    const placePanel = (place: Target) => (
        <>
            <PanelHead
                title={place.name}
                lines={[...place.details, ...(here ? [t('umrahMap.away', { distance: formatDistance(distanceM(here, place), i18n.language) })] : [])]}
                onClose={() => setStage(BROWSE)}
            />
            <AppButton
                title={t('umrahMap.directions')}
                size="large"
                icon={<Navigation size={20} color={theme.headerText} />}
                onPress={() => { void directions(place, mode); }}
            />
            <View style={styles.actions}>
                {place.lodging && !place.saved && (
                    <AppButton
                        title={t('umrahMap.hotel.saveThis')}
                        variant="ghost"
                        icon={<House size={18} color={theme.primary} />}
                        onPress={() => { void keepHotel(place, place.details.length ? place.name : ''); }}
                    />
                )}
                {place.saved && (
                    <AppButton
                        title={t('umrahMap.hotel.remove')}
                        variant="ghost"
                        icon={<Trash2 size={18} color={theme.primary} />}
                        onPress={() => {
                            void removeHotel();
                            setStage(BROWSE);
                        }}
                    />
                )}
                {!!place.phone && (
                    <AppButton
                        title={t('umrahMap.call')}
                        variant="ghost"
                        icon={<Phone size={18} color={theme.primary} />}
                        onPress={() => { Linking.openURL(`tel:${place.phone!.replace(/[^+\d]/g, '')}`).catch(() => { }); }}
                    />
                )}
            </View>
        </>
    );

    const panel = () => {
        if (stage.at === 'route') {
            if (followed && shownRoute) {
                return (
                    <FollowPanel
                        route={shownRoute}
                        following={following}
                        from={fix}
                        arrived={arrived}
                        warning={positionText}
                        notice={notice}
                        onFinish={stopFollowing}
                    />
                );
            }
            return (
                <RoutePanel
                    title={stage.target.name}
                    mode={mode}
                    onMode={next => { void openRoute(stage.target, next, here ?? centerOf(region), fewStairs); }}
                    fewStairs={fewStairs}
                    onFewStairs={next => {
                        setFewStairs(next);
                        AsyncStorage.setItem(FEW_STAIRS_KEY, next ? '1' : '').catch(() => { });
                        void openRoute(stage.target, mode, here ?? centerOf(region), next);
                    }}
                    route={route}
                    from={here ? undefined : t(`umrahMap.from.${region}`)}
                    onStart={here ? () => follow(mode, here) : undefined}
                    onClose={() => setStage(BROWSE)}
                />
            );
        }
        if (stage.at === 'place') return placePanel(stage.target);
        const findHotel = (
            <AppButton
                title={t('umrahMap.hotel.find')}
                size="large"
                variant="outline"
                icon={<Search size={20} color={theme.primary} />}
                onPress={() => {
                    setStage(BROWSE);
                    setQuery(t('umrahMap.kinds.hotel'));
                    setSearching(true);
                }}
            />
        );
        if (stage.at === 'mark') {
            const { target: marked } = stage;
            return (
                <>
                    <PanelHead title={t('umrahMap.hotel.save')} lines={[t('umrahMap.hotel.mark')]} onClose={() => setStage(BROWSE)} />
                    {marked ? (
                        <AppButton
                            title={t('umrahMap.hotel.keepMark')}
                            size="large"
                            icon={<House size={20} color={theme.headerText} />}
                            onPress={() => { void keepHotel(marked, marked.details.length ? marked.name : ''); }}
                        />
                    ) : findHotel}
                </>
            );
        }
        if (stage.at === 'hotel') {
            return (
                <>
                    <PanelHead title={t('umrahMap.hotel.save')} onClose={() => setStage(BROWSE)} />
                    <AppButton
                        title={t('umrahMap.hotel.here')}
                        size="large"
                        loading={saving}
                        icon={<LocateFixed size={20} color={theme.headerText} />}
                        onPress={() => { void keepHere(); }}
                    />
                    {findHotel}
                </>
            );
        }
        return hotel ? (
            <AppButton
                title={t('umrahMap.hotel.go')}
                size="large"
                icon={<House size={20} color={theme.headerText} />}
                onPress={() => { void leadToHotel(hotel); }}
            />
        ) : hotel === null ? (
            <AppButton
                title={t('umrahMap.hotel.save')}
                size="large"
                variant="outline"
                icon={<House size={20} color={theme.primary} />}
                onPress={() => setStage({ at: 'hotel' })}
            />
        ) : null;
    };

    const cities = (
        <View style={styles.cities} accessibilityLabel={t('umrahMap.region')}>
            {MAP_REGIONS.map(({ id }) => (
                <RuledChoice key={id} label={t(`umrahMap.regions.${id}`)} selected={id === region} onPress={() => chooseRegion(id)} />
            ))}
        </View>
    );

    const body = () => {
        if (!installed) return <LoadingView />;
        if (!pack) {
            const missing = MAP_REGIONS.map(({ id }) => id).filter(id => !installed[id]);
            const none = missing.length === MAP_REGIONS.length;
            return (
                <>
                    {!none && <View style={styles.top}>{cities}</View>}
                    <DownloadPane regions={none ? missing : [region]} offered={offered} onStart={chooseRegion} />
                </>
            );
        }
        return (
            <>
                {!followed && (
                    <View style={styles.top}>
                        {!searching && cities}
                        <SearchInput
                            icon
                            value={query}
                            onChangeText={text => {
                                setQuery(text);
                                setSearching(true);
                            }}
                            onFocus={() => setSearching(true)}
                            onClear={() => setQuery('')}
                            placeholder={t('umrahMap.search')}
                            autoCorrect={false}
                            returnKeyType="search"
                            style={styles.search}
                        />
                        {searching && <AppButton title={t('common.cancel')} variant="ghost" onPress={closeSearch} />}
                    </View>
                )}
                <View style={[common.flex1, wide && styles.beside]}>
                    <View style={common.flex1}>
                        <LeafletMap
                            region={region}
                            center={view.center}
                            zoom={view.zoom}
                            recenter={view.turn}
                            keepZoom
                            user={fix}
                            markers={markers}
                            route={line}
                            fit={fit}
                            onMarkerPress={id => { if (id === 'hotel' && hotel && stage.at !== 'route') choose(targetOfHotel(hotel, t)); }}
                            onTap={onTap}
                            onHold={onHold}
                            onDrag={() => setLoose(true)}
                            style={common.flex1}
                        />
                        <LocateButton onLocate={locate} style={styles.locate} />
                    </View>
                    <View style={[styles.panel, followed && styles.panelFollowing, wide && styles.panelBeside]}>
                        <ScrollView
                            keyboardShouldPersistTaps="handled"
                            style={styles.panelScroll}
                            contentContainerStyle={[styles.panelContent, { paddingBottom: SPACING.md + (wide ? 0 : insets.bottom) }]}
                        >
                            {failed && <Text style={common.text}>{t('umrahMap.loadFailed')}</Text>}
                            {/* Marking the hotel says by itself that the position is rough */}
                            {!followed && (stage.at !== 'mark' || positionState !== 'found') && positionNotice}
                            {!followed && !!notice && <Text style={common.smallText} accessibilityLiveRegion="polite">{notice}</Text>}
                            {panel()}
                        </ScrollView>
                    </View>
                    {searching && (
                        <PlaceList
                            index={places?.region === region ? places.index : null}
                            query={searched}
                            near={near}
                            hotel={hotel?.region === region ? hotel : null}
                            onQuery={setQuery}
                            onChoose={choose}
                        />
                    )}
                </View>
            </>
        );
    };

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('umrahMap.title')}
                showBackButton
                onBackPress={() => { if (!stepBack()) navigation.goBack(); }}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />
            {body()}
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    top: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: SPACING.md,
        rowGap: SPACING.xs,
        paddingHorizontal: SPACING.md,
        paddingBottom: SPACING.sm,
    },
    cities: {
        flexDirection: 'row',
        gap: SPACING.md,
    },
    search: {
        flexGrow: 1,
        flexShrink: 1,
        flexBasis: 180,
    },
    beside: {
        flexDirection: 'row-reverse',
    },
    // Clear of the map's credit in the corner
    locate: {
        right: SPACING.md,
        bottom: SPACING.xl,
    },
    panel: {
        maxHeight: '60%',
        borderTopWidth: 1,
        borderColor: theme.border,
        borderTopLeftRadius: RADIUS.lg,
        borderTopRightRadius: RADIUS.lg,
        backgroundColor: theme.cardBackground,
        overflow: 'hidden',
    },
    panelFollowing: {
        backgroundColor: theme.featured,
        borderColor: theme.featuredBorder,
    },
    panelBeside: {
        width: 380,
        maxHeight: '100%',
        borderTopWidth: 0,
        borderRightWidth: 1,
        borderTopLeftRadius: 0,
        borderTopRightRadius: 0,
    },
    panelScroll: {
        flexGrow: 0,
    },
    panelContent: {
        gap: SPACING.md,
        padding: SPACING.md,
    },
    actions: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: SPACING.sm,
    },
    notice: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
    },
    noticeAction: {
        minHeight: 44,
        justifyContent: 'center',
    },
    noticeActionText: {
        fontSize: 14,
        fontWeight: '600',
        color: theme.iconPrimary,
    },
});
