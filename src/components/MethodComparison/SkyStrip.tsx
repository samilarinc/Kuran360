import React from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Rect, Stop } from 'react-native-svg';
import type { PrayerMethodId } from '@/data/prayerMethods';

/** The marks lie on every colour between night and noon: light ones with a dark edge */
const EDGE = '#10261D';
const SUN = '#FFE9A0';

interface SkyStripProps {
    id: PrayerMethodId;
    /** From one end of the line to the other */
    sky: string[];
    /** Where the method's time is on the line, 0-1; null when it has none */
    at: number | null;
    /** Where the time of the method in use is */
    usedAt: number | null;
}

const percent = (share: number) => `${(share * 100).toFixed(2)}%`;

/** One method's stretch of the sky: the sun at its time, and a bar from the dashed line of the method in use */
export const SkyStrip: React.FC<SkyStripProps> = React.memo(({ id, sky, at, usedAt }) => (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
            <LinearGradient id={`sky-${id}`} x1="0" y1="0" x2="1" y2="0">
                {sky.map((color, i) => <Stop key={i} offset={i / (sky.length - 1)} stopColor={color} />)}
            </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#sky-${id})`} />
        {usedAt !== null && (
            <>
                <Line x1={percent(usedAt)} x2={percent(usedAt)} y1="0" y2="100%" stroke={EDGE} strokeWidth={4} strokeOpacity={0.45} />
                <Line x1={percent(usedAt)} x2={percent(usedAt)} y1="0" y2="100%" stroke="#FFFFFF" strokeWidth={2} strokeDasharray="5 4" />
            </>
        )}
        {at !== null && usedAt !== null && at !== usedAt && (
            <>
                <Line x1={percent(usedAt)} x2={percent(at)} y1="50%" y2="50%" stroke={EDGE} strokeWidth={8} />
                <Line x1={percent(usedAt)} x2={percent(at)} y1="50%" y2="50%" stroke="#FFFFFF" strokeWidth={5} />
            </>
        )}
        {at !== null && <Circle cx={percent(at)} cy="50%" r={8} fill={SUN} stroke={EDGE} strokeWidth={2.5} />}
    </Svg>
));
SkyStrip.displayName = 'SkyStrip';
