import React from 'react';
import { Platform, StyleProp, View, ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { MoonPhaseInfo } from '@/utils/hijriCalendar';
import { moonShadowPath } from '@/utils/moonPath';

interface MoonShadowProps {
    /** Radius of the moon it covers */
    r: number;
    phase: MoonPhaseInfo;
    color: string;
    /** Softens the edge between light and dark (web only) */
    blur?: number;
    style?: StyleProp<ViewStyle>;
}

/** The dark part of a moon disc. It reaches past the disc on every side, so the disc has to clip it. */
export const MoonShadow: React.FC<MoonShadowProps> = ({ r, phase, color, blur, style }) => {
    const pad = Math.max(2, r * 0.2);
    const size = (r + pad) * 2;
    return (
        <View
            pointerEvents="none"
            style={[
                { position: 'absolute', width: size, height: size },
                blur && Platform.OS === 'web' ? ({ filter: `blur(${blur}px)` } as any) : null,
                style,
            ]}
        >
            <Svg width={size} height={size} viewBox={`${-r - pad} ${-r - pad} ${size} ${size}`}>
                <Path d={moonShadowPath(r, pad, phase)} fill={color} />
            </Svg>
        </View>
    );
};
