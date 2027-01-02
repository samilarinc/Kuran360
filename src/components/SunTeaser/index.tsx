import React, { useMemo, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { ChevronRight } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { GILDING, PAPER, onSky } from '@/components/SunScene/colors';
import { useTheme } from '@/contexts/ThemeContext';
import type { PrayerMethodId } from '@/data/prayerMethods';
import { screenLinkProps } from '@/navigation/webLinks';
import type { PrayerLocation } from '@/services/prayerTimes';
import { SPACING } from '@/theme';
import { colorAt, skyColor, sunAltitude, zenithColor } from '@/utils/sky';
import { makeSunDay, sunDate, sunNow } from '@/utils/sunDay';
import { DAY_RADIUS, GROUND, makeScene, toMinute, trackAt } from '@/utils/sunScene';

const HEIGHT = 92;
/** The arc keeps to this share of the width, beside the title */
const ARC_SHARE = 0.5;
const ARC_TOP = 6;
const CHEVRON_ROOM = 40;

interface SunTeaserProps {
    location: PrayerLocation;
    /** null while it isn't known: the card keeps its place */
    method: PrayerMethodId | null;
    now: Date;
    onPress: () => void;
}

/** The sky as it is now with the sun on its way, leading to the sun's own screen */
export const SunTeaser: React.FC<SunTeaserProps> = ({ location, method, now, onPress }) => {
    const { common } = useTheme();
    const { t } = useTranslation();
    const [width, setWidth] = useState(0);

    const ms = sunNow(location.zone, now.getTime());
    const { year, month, day: dayOfMonth } = sunDate(location, method ?? 'diyanet', ms);
    const view = useMemo(() => {
        if (!method || !width) return null;
        const day = makeSunDay(location, method, location.asrFactor ?? null, { year, month, day: dayOfMonth });
        return { day, scene: makeScene(day, { width: Math.round(width * ARC_SHARE), height: HEIGHT, top: ARC_TOP, fill: true }, null) };
    }, [location, method, width, year, month, dayOfMonth]);

    const altitude = sunAltitude(location.lat, location.lng, ms);
    const text = onSky(altitude);
    const { color } = text;
    const draw = () => {
        if (!view) return null;
        const { day, scene } = view;
        const minute = toMinute(day, ms);
        const [x, y] = [trackAt(scene.tracks.x, minute, 0), trackAt(scene.tracks.y, minute, 0)];
        const { horizonY } = scene;
        const left = width - scene.size.width - CHEVRON_ROOM;
        return (
            <Svg width={width} height={HEIGHT} style={StyleSheet.absoluteFill}>
                <Defs>
                    <LinearGradient id="sun-teaser" x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor={zenithColor(altitude)} />
                        <Stop offset="1" stopColor={skyColor(altitude)} />
                    </LinearGradient>
                    <ClipPath id="sun-teaser-up"><Rect width={scene.size.width} height={horizonY} /></ClipPath>
                    <ClipPath id="sun-teaser-down"><Rect y={horizonY} width={scene.size.width} height={HEIGHT} /></ClipPath>
                </Defs>
                <Rect width={width} height={horizonY} fill="url(#sun-teaser)" />
                <Rect y={horizonY} width={width} height={HEIGHT - horizonY} fill={colorAt(GROUND, altitude)} />
                <G transform={`translate(${left} 0)`}>
                    <G clipPath="url(#sun-teaser-up)">
                        <Path d={scene.path} fill="none" stroke={color} strokeOpacity={0.5} strokeWidth={1.3} strokeDasharray="1 5" strokeLinecap="round" />
                        <Circle cx={x} cy={y} r={DAY_RADIUS * 0.8} fill={altitude < 8 ? '#FFA552' : '#FFF3C4'} />
                    </G>
                    <G clipPath="url(#sun-teaser-down)">
                        <Path d={scene.path} fill="none" stroke={PAPER} strokeOpacity={0.35} strokeWidth={1.3} strokeDasharray="1 5" strokeLinecap="round" />
                        <Circle cx={x} cy={y} r={DAY_RADIUS * 0.7} fill={GILDING} fillOpacity={0.2} stroke={GILDING} strokeWidth={1.3} strokeDasharray="3 2" />
                    </G>
                </G>
            </Svg>
        );
    };

    return (
        <TouchableOpacity
            style={[common.groupCard, styles.card, { backgroundColor: skyColor(altitude) }]}
            onPress={onPress}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={t('screenTitles.sun')}
            onLayout={(event: LayoutChangeEvent) => setWidth(Math.round(event.nativeEvent.layout.width) - 2)}
            {...screenLinkProps}
        >
            {draw()}
            <Text style={[styles.title, text]} maxFontSizeMultiplier={1.4}>{t('screenTitles.sun')}</Text>
            <View style={styles.chevron}><ChevronRight size={18} color={color} /></View>
        </TouchableOpacity>
    );
};

const styles = StyleSheet.create({
    card: {
        height: HEIGHT,
    },
    title: {
        position: 'absolute',
        left: SPACING.md,
        top: SPACING.sm + SPACING.xs,
        maxWidth: '44%',
        fontFamily: 'Lora_600SemiBold',
        fontSize: 20,
        lineHeight: 25,
    },
    chevron: {
        position: 'absolute',
        right: SPACING.sm + SPACING.xs,
        top: SPACING.sm + SPACING.xs + 3,
    },
});
