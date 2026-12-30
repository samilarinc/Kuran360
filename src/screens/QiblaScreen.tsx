import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { View, Text, TouchableOpacity, Platform, useWindowDimensions } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import Svg, { Circle, Line, Rect, Polygon, G, Text as SvgText } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { LoadingView } from '@/components/LoadingView';
import { LeafletMap, MAP_AVAILABLE } from '@/components/LeafletMap';
import { LocateButton } from '@/components/LocateButton';
import { useCompassHeading } from '@/hooks/useCompassHeading';
import { getCurrentPoint } from '@/services/places';
import { getQiblaBearing, getKaabaDistanceKm, getQiblaPath, shortestAngleDelta } from '@/utils/qibla';
import { createStyles } from './QiblaScreen.styles';
import { guideTarget } from '@/services/guide';

const ALIGNED_TOLERANCE_DEG = 3;
const MAX_COMPASS_SIZE = 320;
const NEAR_KAABA_KM = 1.5;
/** The direction barely changes within a city, so an hour-old position beats waiting for a fix indoors */
const KNOWN_POSITION_AGE_MS = 60 * 60 * 1000;

const MAP_ZOOM = 16;

type QiblaView = 'compass' | 'map';
type LocationState = 'loading' | 'denied' | 'error' | 'ready';

// iOS Safari only hands out orientation data after a tap
const needsCompassGesture = () =>
    Platform.OS === 'web' &&
    typeof (globalThis as any).DeviceOrientationEvent?.requestPermission === 'function';

export const QiblaScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
    const { theme, common } = useTheme();
    const { t, i18n } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { width } = useWindowDimensions();
    const { heading, status: compassStatus, needsCalibration, start: startCompass } = useCompassHeading();
    const [locationState, setLocationState] = useState<LocationState>('loading');
    const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);

    const [chosenView, setChosenView] = useState<QiblaView | null>(null);
    // Bumped by the locate button to bring the map back to the user
    const [recenter, setRecenter] = useState(0);

    const locate = useCallback(async () => {
        setLocationState('loading');
        try {
            const point = await getCurrentPoint(false, KNOWN_POSITION_AGE_MS);
            if (!point) {
                setLocationState('denied');
                return;
            }
            setCoords({ latitude: point.lat, longitude: point.lng });
            setLocationState('ready');
            if (!needsCompassGesture()) void startCompass();
        } catch (error) {
            console.error('Error getting location for qibla:', error);
            setLocationState('error');
        }
    }, [startCompass]);

    // Refreshes the position in place: the map stays open while it looks
    const relocate = async () => {
        try {
            const now = await getCurrentPoint();
            if (!now) return false;
            setCoords({ latitude: now.lat, longitude: now.lng });
            setRecenter(n => n + 1);
            return true;
        } catch {
            return false;
        }
    };

    useEffect(() => {
        void locate();
    }, [locate]);

    const bearing = useMemo(
        () => (coords ? getQiblaBearing(coords.latitude, coords.longitude) : null),
        [coords],
    );
    const distanceKm = useMemo(
        () => (coords ? getKaabaDistanceKm(coords.latitude, coords.longitude) : null),
        [coords],
    );

    const here = useMemo(() => (coords ? { lat: coords.latitude, lng: coords.longitude } : null), [coords]);
    const path = useMemo(() => (coords ? getQiblaPath(coords.latitude, coords.longitude) : []), [coords]);
    const kaaba = useMemo(
        () => (path.length ? [{ id: 'kaaba', label: t('qiblaScreen.kaaba'), selected: true, ...path[path.length - 1] }] : []),
        [path, t],
    );
    // Without a compass sensor the map is what helps, so it opens first there
    const view: QiblaView = !MAP_AVAILABLE ? 'compass' : chosenView ?? (compassStatus === 'unsupported' ? 'map' : 'compass');

    const compassSize = Math.min(width - 64, MAX_COMPASS_SIZE);
    const isAligned =
        heading !== null && bearing !== null &&
        Math.abs(shortestAngleDelta(heading, bearing)) <= ALIGNED_TOLERANCE_DEG;
    const showDial = locationState === 'ready';
    const isNearKaaba = distanceKm !== null && distanceKm < NEAR_KAABA_KM;
    const compassLive = heading !== null && compassStatus === 'active';

    const renderDial = (qiblaBearing: number) => {
        const ticks = Array.from({ length: 72 }, (_, i) => i * 5);
        const cardinals = [
            { label: t('qiblaScreen.north'), angle: 0, color: theme.error },
            { label: t('qiblaScreen.east'), angle: 90, color: theme.text },
            { label: t('qiblaScreen.south'), angle: 180, color: theme.text },
            { label: t('qiblaScreen.west'), angle: 270, color: theme.text },
        ];

        return (
            <View ref={guideTarget('qibla-compass')} collapsable={false} style={styles.compassWrap}>
                <Svg width={24} height={24} viewBox="0 0 24 24" style={styles.pointer}>
                    <Polygon points="12,22 3,4 21,4" fill={isAligned ? theme.success : theme.accent} />
                </Svg>
                <View style={{ transform: [{ rotate: `${compassLive ? -(heading ?? 0) : 0}deg` }] }}>
                    <Svg width={compassSize} height={compassSize} viewBox="0 0 100 100">
                        <Circle cx={50} cy={50} r={48} fill={theme.cardBackground} stroke={isAligned ? theme.success : theme.border} strokeWidth={isAligned ? 2 : 1} />
                        {ticks.map(angle => {
                            const major = angle % 90 === 0;
                            const medium = angle % 30 === 0;
                            return (
                                <Line
                                    key={angle}
                                    x1={50} y1={3}
                                    x2={50} y2={major ? 9 : medium ? 7 : 5}
                                    stroke={major ? theme.text : theme.textSecondary}
                                    strokeWidth={major ? 1 : 0.5}
                                    transform={`rotate(${angle} 50 50)`}
                                />
                            );
                        })}
                        {cardinals.map(({ label, angle, color }) => (
                            <G key={angle} transform={`rotate(${angle} 50 50)`}>
                                <SvgText x={50} y={20} fontSize={8} fontWeight="bold" fill={color} textAnchor="middle">{label}</SvgText>
                            </G>
                        ))}
                        <G transform={`rotate(${qiblaBearing} 50 50)`}>
                            <Line x1={50} y1={50} x2={50} y2={30} stroke={theme.primary} strokeWidth={2} strokeLinecap="round" />
                            {/* The Kaaba is black in every theme; the gilded outline keeps it visible on the dark dial */}
                            <Rect x={44} y={24} width={12} height={12} rx={1.5} fill="#1B1B1B" stroke={theme.accent} strokeWidth={0.6} />
                            <Rect x={44} y={27.5} width={12} height={2.2} fill={theme.accent} />
                        </G>
                        <Circle cx={50} cy={50} r={2.5} fill={theme.primary} />
                    </Svg>
                </View>
            </View>
        );
    };

    const renderStatus = () => {
        if (locationState === 'loading') {
            return <LoadingView text={t('qiblaScreen.locating')} />;
        }
        if (locationState === 'denied' || locationState === 'error') {
            return (
                <View style={styles.statusBox}>
                    <Text style={styles.hintText}>
                        {t(locationState === 'denied' ? 'qiblaScreen.permissionDeniedMessage' : 'qiblaScreen.locationErrorMessage')}
                    </Text>
                    <AppButton title={t('qiblaScreen.retry')} onPress={locate} />
                </View>
            );
        }
        if (compassStatus === 'idle' || compassStatus === 'denied') {
            return (
                <View style={styles.statusBox}>
                    <Text style={styles.hintText}>
                        {t(compassStatus === 'denied' ? 'qiblaScreen.sensorDeniedMessage' : 'qiblaScreen.startHint')}
                    </Text>
                    <AppButton title={t('qiblaScreen.startCompass')} onPress={startCompass} />
                </View>
            );
        }
        if (compassStatus === 'unsupported') {
            return <Text style={styles.hintText}>{t('qiblaScreen.noSensor')}</Text>;
        }
        if (!compassLive) {
            return <LoadingView text={t('qiblaScreen.calibrating')} />;
        }
        return (
            <View style={styles.statusBox}>
                <Text style={isAligned ? styles.alignedText : styles.hintText}>
                    {t(isAligned ? 'qiblaScreen.aligned' : 'qiblaScreen.turnHint')}
                </Text>
                {needsCalibration && <Text style={common.smallText}>{t('qiblaScreen.calibrationHint')}</Text>}
            </View>
        );
    };

    return (
        <View style={common.container}>
            <AppHeader
                title={t('screenTitles.qibla')}
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />

            <View style={[common.pMd, common.gapMd]}>
                {bearing !== null && distanceKm !== null && locationState === 'ready' && (
                    <View style={styles.infoCard}>
                        <Text style={styles.infoTitle}>
                            {t('qiblaScreen.bearing', { degrees: Math.round(bearing) })}
                        </Text>
                        <Text style={styles.infoDetail}>
                            {t('qiblaScreen.distance', { km: Math.round(distanceKm).toLocaleString(i18n.language) })}
                        </Text>
                    </View>
                )}

                {showDial && isNearKaaba && (
                    <View style={styles.nearNotice}>
                        <Text style={styles.nearNoticeText}>{t('qiblaScreen.nearKaaba')}</Text>
                    </View>
                )}

                {showDial && MAP_AVAILABLE && (
                    <View ref={guideTarget('qibla-view')} collapsable={false} style={common.segmented} accessibilityRole="radiogroup">
                        {(['compass', 'map'] as QiblaView[]).map(option => {
                            const selected = view === option;
                            return (
                                <TouchableOpacity
                                    key={option}
                                    style={[common.segment, selected && common.segmentActive]}
                                    onPress={() => setChosenView(option)}
                                    accessibilityRole="radio"
                                    accessibilityState={{ selected }}
                                >
                                    <Text style={[common.segmentText, selected && common.segmentTextActive]}>{t(`qiblaScreen.${option}`)}</Text>
                                    {selected && <View style={common.segmentGilding} />}
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                )}
            </View>

            {showDial && view === 'map' && here ? (
                <View style={common.flex1}>
                    <LeafletMap
                        center={here}
                        recenter={recenter}
                        zoom={MAP_ZOOM}
                        user={here}
                        path={path}
                        markers={kaaba}
                        style={common.flex1}
                    />
                    <LocateButton onLocate={relocate} style={styles.locate} />
                </View>
            ) : (
                <ScrollView contentContainerStyle={common.pMd}>
                    {showDial && bearing !== null && renderDial(bearing)}
                    {renderStatus()}
                </ScrollView>
            )}
        </View>
    );
};
