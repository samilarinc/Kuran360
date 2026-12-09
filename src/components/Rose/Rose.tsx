import React from 'react';
import Svg, { Path } from 'react-native-svg';
import type { LucideIcon } from 'lucide-react-native';
import { ROSE_HEIGHT, ROSE_PATH, ROSE_WIDTH } from './roseArt';

interface RoseProps {
    /** Height; the drawing is centered in a square this wide */
    size: number;
    color: string;
    /** Thickens the lines, which are too fine to see at icon size */
    bold?: boolean;
}

// Square viewBox around the taller-than-wide drawing, so it sits in icon slots like the lucide icons
const PAD = (ROSE_HEIGHT - ROSE_WIDTH) / 2;
const VIEW_BOX = `${-PAD} 0 ${ROSE_HEIGHT} ${ROSE_HEIGHT}`;

/** The rose, the old emblem of the Prophet, in line art; takes size and color like a lucide icon */
export const Rose: React.FC<RoseProps> = ({ size, color, bold }) => (
    <Svg width={size} height={size} viewBox={VIEW_BOX} accessible={false}>
        <Path
            d={ROSE_PATH}
            fill={color}
            fillRule="evenodd"
            stroke={color}
            strokeWidth={bold ? 16 : 8}
            strokeLinejoin="round"
        />
    </Svg>
);

const BoldRose: React.FC<{ size?: number; color?: string }> = ({ size = 24, color = 'currentColor' }) => (
    <Rose size={size} color={color} bold />
);

/** The rose where a lucide icon is expected (menu tiles, shortcuts), with lines bold enough for that size */
export const RoseIcon = BoldRose as unknown as LucideIcon;
