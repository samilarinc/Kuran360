import React from 'react';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';

const LAPS = 7;
const SIZE = 220;
const C = SIZE / 2;
const FIRST_RING = 38;
const RING_GAP = 8;
/** Degrees on screen, clockwise from the right, where a tawaf starts: the Black Stone's corner */
const START = 45;

const at = (radius: number, deg: number) => ({
    x: C + radius * Math.cos((deg * Math.PI) / 180),
    y: C + radius * Math.sin((deg * Math.PI) / 180),
});

/**
 * The Kaaba from above with one ring per lap, turned so the Black Stone's corner is at the bottom right and the Hijr
 * at the top. Laps go counterclockwise, outside the Hijr; the lap being walked carries the arrows.
 * `position` marks the walker, in degrees counterclockwise from the Black Stone line.
 */
export const TawafDiagram: React.FC<{ count: number; size: number; position?: number | null }> = ({ count, size, position = null }) => {
    const { theme } = useTheme();
    const { t } = useTranslation();
    const outer = FIRST_RING + (LAPS - 1) * RING_GAP;
    const start = at(outer + 5, START);
    const current = count < LAPS ? FIRST_RING + count * RING_GAP : null;

    const walker = current !== null && position !== null ? at(current, START - position) : null;

    return (
        <Svg width={size} height={size} viewBox={`0 0 ${SIZE} ${SIZE}`}>
            {Array.from({ length: LAPS }, (_, lap) => (
                <Circle
                    key={lap}
                    cx={C} cy={C} r={FIRST_RING + lap * RING_GAP}
                    fill="none"
                    stroke={lap < count ? theme.primary : lap === count ? theme.accent : theme.border}
                    strokeWidth={lap < count ? 4 : lap === count ? 2.5 : 1.2}
                />
            ))}
            {current !== null && [0, 90, 180, 270].map(deg => {
                const { x, y } = at(current, deg);
                return (
                    <Path
                        key={deg}
                        d="M -5 4 L 0 -5 L 5 4 Z"
                        fill={theme.accent}
                        transform={`translate(${x} ${y}) rotate(${deg})`}
                    />
                );
            })}

            {/* The Hijr, the low wall a tawaf passes outside of */}
            <Path d={`M ${C - 13} ${C - 18} A 13 13 0 0 1 ${C + 13} ${C - 18}`} fill="none" stroke={theme.textSecondary} strokeWidth={2.5} />
            {/* The Kaaba is black in every theme; the gilded outline keeps it visible on dark cards */}
            <Rect x={C - 14} y={C - 15} width={28} height={30} fill="#1B1B1B" stroke={theme.accent} strokeWidth={1} />

            <Line x1={C + 14} y1={C + 15} x2={start.x} y2={start.y} stroke={theme.success} strokeWidth={2} strokeDasharray="4 3" />
            <Circle cx={C + 14} cy={C + 15} r={3.5} fill={theme.success} />
            <Circle cx={C - 14} cy={C + 15} r={2.5} fill={theme.accent} />
            <G>
                <SvgText x={SIZE - 2} y={SIZE - 12} fontSize={10} fontWeight="bold" fill={theme.text} textAnchor="end">
                    {t('umrahProgressScreen.blackStone')}
                </SvgText>
                <Line x1={C - 16} y1={C + 17} x2={C - (outer + 5) * 0.707} y2={C + (outer + 5) * 0.707} stroke={theme.textSecondary} strokeWidth={0.8} />
                <SvgText x={2} y={SIZE - 12} fontSize={10} fill={theme.textSecondary} textAnchor="start">
                    {t('umrahProgressScreen.yemeniCorner')}
                </SvgText>
            </G>
            {walker && <Circle cx={walker.x} cy={walker.y} r={6} fill={theme.primary} stroke={theme.surface} strokeWidth={2} />}
        </Svg>
    );
};
