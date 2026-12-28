import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

const PETALS = 12;
const PETAL_TIPS_RADIUS = 9.6;

const petalPoint = (index: number) => {
    const angle = (index * 2 * Math.PI) / PETALS;
    return `${(12 + PETAL_TIPS_RADIUS * Math.sin(angle)).toFixed(2)} ${(12 - PETAL_TIPS_RADIUS * Math.cos(angle)).toFixed(2)}`;
};
// Shallow arcs bulging outwards between points on a circle
const OUTLINE = `M${petalPoint(0)}${Array.from({ length: PETALS }, (_, i) => `A2.7 2.7 0 0 1 ${petalPoint(i + 1)}`).join('')}Z`;

interface VerseRoseProps {
    size: number;
    fill: string;
    /** The thin ring inside the petals */
    ring: string;
}

/** The round petalled rose that closes a verse in the mushaf */
export const VerseRose: React.FC<VerseRoseProps> = ({ size, fill, ring }) => (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
        <Path d={OUTLINE} fill={fill} />
        <Circle cx={12} cy={12} r={8.2} stroke={ring} strokeWidth={0.5} fill="none" />
    </Svg>
);
