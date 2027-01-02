import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { FLATTENING, SHADOW_BAR, SunScene } from '@/utils/sunScene';
import { Driven } from './Driven';
import type { SunClock } from './sunClock';
import { GILDING } from './colors';

const THICKNESS = 9;

/**
 * A stick standing in the ground with its shadow: the inner ring is as far as the shadow reaches at noon, the outer
 * one a length of the stick, or two, further. Ikindi begins when the shadow has grown out to it.
 */
export const Sundial: React.FC<{ clock: SunClock; scene: SunScene }> = React.memo(({ clock, scene }) => {
    const { t } = useTranslation();
    const { dial, horizonY, size, groundHeight, tracks } = scene;
    if (!dial) return null;
    const { stick, noon, ikindi, steps } = dial;
    const y = dial.y - horizonY;
    const half = ikindi + 4;
    const ringHeight = 2 * (half * FLATTENING + 2);
    return (
        <Driven clock={clock} opacity={tracks.dialShown} style={[StyleSheet.absoluteFill, { top: horizonY }]}>
            <View style={[styles.ground, { width: size.width, height: groundHeight }]}>
                <Svg width={2 * half} height={ringHeight} style={[styles.absolute, { left: dial.x - half, top: y - ringHeight / 2 }]}>
                    <Ellipse cx={half} cy={ringHeight / 2} rx={ikindi} ry={ikindi * FLATTENING} fill="#0B1A14" fillOpacity={0.16} />
                    <Ellipse cx={half} cy={ringHeight / 2} rx={noon} ry={noon * FLATTENING} fill="none" stroke="#F4F1E6" strokeOpacity={0.55} strokeWidth={1.2} strokeDasharray="1 5" strokeLinecap="round" />
                    {steps.map((radius, i) => (
                        <Ellipse
                            key={radius} cx={half} cy={ringHeight / 2} rx={radius} ry={radius * FLATTENING} fill="none"
                            stroke={GILDING} strokeWidth={i === steps.length - 1 ? 2 : 1} strokeOpacity={i === steps.length - 1 ? 1 : 0.6}
                        />
                    ))}
                </Svg>
                <View style={[styles.absolute, { left: dial.x, top: y, transform: [{ scaleY: FLATTENING }] }]}>
                    <Driven clock={clock} rotate={tracks.shadowAngle} opacity={tracks.shadow}>
                        <Driven clock={clock} x={tracks.shadowHalf} scaleX={tracks.shadowLength} style={styles.shadow} />
                    </Driven>
                </View>
                <Text style={[styles.label, { left: dial.x + ikindi + 8, top: y - 10 }]} maxFontSizeMultiplier={1.3} numberOfLines={1}>
                    {t(steps.length === 2 ? 'sun.twoLengths' : 'sun.oneLength')}
                </Text>
            </View>
            <Svg width={16} height={stick + 12} style={[styles.absolute, { left: dial.x - 8, top: y - stick - 8 }]}>
                <Path d={`M6 ${stick + 8}V10H10V${stick + 8}Z`} fill="#F6E7BE" />
                <Circle cx={8} cy={8} r={4} fill={GILDING} />
            </Svg>
        </Driven>
    );
});
Sundial.displayName = 'Sundial';

const styles = StyleSheet.create({
    absolute: {
        position: 'absolute',
    },
    ground: {
        position: 'absolute',
        overflow: 'hidden',
    },
    shadow: {
        position: 'absolute',
        left: -SHADOW_BAR / 2,
        top: -THICKNESS / 2,
        width: SHADOW_BAR,
        height: THICKNESS,
        backgroundColor: '#04100B',
        opacity: 0.55,
    },
    label: {
        position: 'absolute',
        fontSize: 13,
        lineHeight: 20,
        fontWeight: '600',
        color: '#F7E6B8',
    },
});
