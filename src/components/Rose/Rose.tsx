import React, { useId } from 'react';
import Svg, { Defs, G, Mask, Path, Rect } from 'react-native-svg';
import type { LucideIcon } from 'lucide-react-native';

/** A rose in silhouette (64×64), the old emblem of the Prophet: the bloom, its sepals, the stem and a leaf */
const BLOOM = 'M20 30C14 26 13 18 17 13C19 9 23 8 26 9C28 6 33 5 36 7C40 6 45 9 45 14C48 19 47 27 42 31C38 35 32 37 28 36C24 36 21 33 20 30Z';
const SEPALS = [
    'M25 34C20 37 15 38 11 36C15 33 19 31 23 31Z',
    'M36 34C41 34 46 34 50 31C47 37 41 39 35 37Z',
];
const STEM = 'M30 36C31 44 29 52 24 60';
const LEAF = 'M29.5 50C33 44 40 41 47 40C45 47 38 52 29.5 50Z';
/** Lines cut out of the silhouette: the petals' spiral and folds, and the leaf's vein */
const CUTS = [
    'M36 7.5C37 10 38.5 12 41.5 13',
    'M17.5 13.5C19.5 15.5 20.8 17.5 21.2 20',
    'M31 17C29 15 26 17 27 20C28 23 33 23 35 20C37 16 33 12 29 13',
    'M23 21C23 27 29 30 35 28C40 26 41 20 38 15',
    'M18.5 22C19 30 26 34 33 33C38 32 42 28 43.5 24',
    'M24 12C27 10.5 31 10.5 33.5 12',
    'M31.5 49.5C36 47 40 45 44.5 42',
];

interface RoseProps {
    size: number;
    /** The bloom's color */
    color: string;
    /** Stem, sepals and leaf; the bloom's color when not given */
    leafColor?: string;
}

/** The rose with its lines cut through, so it sits on any background; takes size and color like a lucide icon */
export const Rose: React.FC<RoseProps> = ({ size, color, leafColor = color }) => {
    // One mask per rose: ids are global on the web, and useId's colons don't survive url(#…)
    const mask = `rose${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
    return (
        <Svg width={size} height={size} viewBox="0 0 64 64" accessible={false}>
            <Defs>
                <Mask id={mask} maskUnits="userSpaceOnUse" x={0} y={0} width={64} height={64}>
                    <Rect width={64} height={64} fill="white" />
                    {CUTS.map(d => <Path key={d} d={d} stroke="black" strokeWidth={1.4} strokeLinecap="round" fill="none" />)}
                </Mask>
            </Defs>
            <G mask={`url(#${mask})`}>
                <Path d={STEM} stroke={leafColor} strokeWidth={2.4} strokeLinecap="round" fill="none" />
                {SEPALS.map(d => <Path key={d} d={d} fill={leafColor} />)}
                <Path d={LEAF} fill={leafColor} />
                <Path d={BLOOM} fill={color} />
            </G>
        </Svg>
    );
};

/** The rose where a lucide icon is expected (menu tiles, shortcuts): it takes the same size and color */
export const RoseIcon = Rose as unknown as LucideIcon;
