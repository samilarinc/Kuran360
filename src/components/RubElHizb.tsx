import React from 'react';
import Svg, { Rect } from 'react-native-svg';

interface RubElHizbProps {
    size: number;
    color: string;
    /** Inside colour; the outline only shows when it differs from `color` */
    fill: string;
}

/** The eight-pointed star (۞) of the mushaf's margins: two squares, one turned 45° */
export const RubElHizb: React.FC<RubElHizbProps> = ({ size, color, fill }) => (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
        <Rect x={5} y={5} width={14} height={14} stroke={color} strokeWidth={1.8} fill={fill} />
        <Rect
            x={5}
            y={5}
            width={14}
            height={14}
            stroke={color}
            strokeWidth={1.8}
            fill={fill}
            transform="rotate(45 12 12)"
        />
    </Svg>
);
