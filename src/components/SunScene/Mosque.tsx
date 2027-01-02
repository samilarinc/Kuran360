import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { MOSQUE } from '@/utils/sunScene';

const DOMES = [
    // The great dome on its drum, with the half domes leaning on it
    'M82 100V91H84C84 64 103 51 120 50C137 51 156 64 156 91H158V100Z',
    'M52 116C52 99 64 90 84 89V116Z', 'M156 116V89C176 90 188 99 188 116Z',
    'M80 98H160V118H80Z',
    'M36 150V114H204V150Z',
    // Turrets at the corners of the prayer hall
    'M38 115C38 106 42 103 45 102C48 103 52 106 52 115Z', 'M188 115C188 106 192 103 195 102C198 103 202 106 202 115Z',
    // The courtyard's row of small domes
    'M28 150V134H212V150Z',
    ...[44, 64, 84, 156, 176, 196].map(x => `M${x - 9} 135C${x - 9} 127 ${x - 4} 125 ${x} 124.500C${x + 4} 125 ${x + 9} 127 ${x + 9} 135Z`),
];

const minaret = (x: number) =>
    `M${x - 2.6} 150V34H${x + 2.6}V150ZM${x - 4.5} 150V122L${x - 2.6} 116H${x + 2.6}L${x + 4.5} 122V150Z`
    + `M${x - 3.4} 34L${x} 8L${x + 3.4} 34ZM${x - 5.4} 62H${x + 5.4}V66L${x + 2.6} 70H${x - 2.6}L${x - 5.4} 66Z`
    + `M${x - 5.4} 90H${x + 5.4}V94L${x + 2.6} 98H${x - 2.6}L${x - 5.4} 94Z`;

const SHAPE = [...DOMES, minaret(16), minaret(224)].join('');
const arch = (x: number, y: number, w: number, h: number) => `M${x - w} ${y}V${y - h}C${x - w} ${y - h - w} ${x - w * 0.4} ${y - h - w * 1.3} ${x} ${y - h - w * 1.6}C${x + w * 0.4} ${y - h - w * 1.3} ${x + w} ${y - h - w} ${x + w} ${y - h}V${y}Z`;
const WINDOWS = [
    ...[96, 104, 112, 120, 128, 136, 144].map(x => arch(x, 99, 1.5, 3)),
    ...[60, 76, 100, 120, 140, 164, 180].map(x => arch(x, 130, 2.3, 5)),
    arch(120, 150, 6, 13),
].join('');

/** Seen from afar, in one colour; it stands on the lower edge */
export const Mosque: React.FC<{ scale: number; color: string }> = React.memo(({ scale, color }) => (
    <Svg width={MOSQUE.width * scale} height={MOSQUE.height * scale} viewBox={`0 0 ${MOSQUE.width} ${MOSQUE.height}`}>
        <Path d={SHAPE} fill={color} />
        <Path d="M119.300 51V41H120.700V51Z" fill={color} />
        <Circle cx={120} cy={40} r={2} fill={color} />
    </Svg>
));
Mosque.displayName = 'Mosque';

/** Its windows and the balconies of its minarets at night */
export const Lamps: React.FC<{ scale: number }> = React.memo(({ scale }) => (
    <Svg width={MOSQUE.width * scale} height={MOSQUE.height * scale} viewBox={`0 0 ${MOSQUE.width} ${MOSQUE.height}`}>
        <Path d={WINDOWS} fill="#FFD98A" />
        {[16, 224].flatMap(at => [60, 88].map(y => <Rect key={`${at} ${y}`} x={at - 5.4} y={y} width={10.8} height={2.2} fill="#FFD98A" />))}
    </Svg>
));
Lamps.displayName = 'Lamps';
