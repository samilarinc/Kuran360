import React from 'react';
import Svg, { Circle, Path, Rect, Text as SvgText } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';

const LAPS = 7;
const WIDTH = 280;
const HEIGHT = 150;
const LEFT = 30;
const RIGHT = WIDTH - LEFT;
const TOP = 30;
const ROW = 15;
/** The stretch between the green lights, nearer Safa, as a share of the way */
const GREEN = { from: 0.2, to: 0.36 };

/**
 * Seven walks between Safa and Marwa, one row each, ending at Marwa; the walk under way carries the arrow.
 * `position` marks the walker, 0 at Safa to 1 at Marwa, in place of it.
 */
export const SayDiagram: React.FC<{ count: number; width: number; position?: number | null }> = ({ count, width, position = null }) => {
    const { theme } = useTheme();
    const { t } = useTranslation();
    const rowY = (lap: number) => TOP + lap * ROW;
    const greenX = LEFT + (RIGHT - LEFT) * GREEN.from;
    const greenWidth = (RIGHT - LEFT) * (GREEN.to - GREEN.from);

    return (
        <Svg width={width} height={(width * HEIGHT) / WIDTH} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
            <SvgText x={LEFT} y={14} fontSize={12} fontWeight="bold" fill={theme.text} textAnchor="middle">{t('umrahProgressScreen.safa')}</SvgText>
            <SvgText x={RIGHT} y={14} fontSize={12} fontWeight="bold" fill={theme.text} textAnchor="middle">{t('umrahProgressScreen.merve')}</SvgText>
            <Rect x={greenX} y={TOP - 8} width={greenWidth} height={(LAPS - 1) * ROW + 16} rx={4} fill={theme.success} opacity={0.18} />
            <SvgText x={greenX + greenWidth / 2} y={HEIGHT - 4} fontSize={10} fill={theme.textSecondary} textAnchor="middle">
                {t('umrahProgressScreen.greenLights')}
            </SvgText>
            {Array.from({ length: LAPS }, (_, lap) => {
                const y = rowY(lap);
                const toMerve = lap % 2 === 0;
                const [from, to] = toMerve ? [LEFT, RIGHT] : [RIGHT, LEFT];
                const color = lap < count ? theme.primary : lap === count ? theme.accent : theme.border;
                // The turn at the hill joins each walk to the next one
                const turn = lap < LAPS - 1 ? ` A ${ROW / 2} ${ROW / 2} 0 0 ${toMerve ? 1 : 0} ${to} ${y + ROW}` : '';
                return (
                    <Path
                        key={lap}
                        d={`M ${from} ${y} L ${to} ${y}${turn}`}
                        fill="none" stroke={color} strokeLinecap="round"
                        strokeWidth={lap < count ? 4 : lap === count ? 2.5 : 1.5}
                    />
                );
            })}
            {count < LAPS && position === null && (
                <Path
                    d="M -6 -6 L 7 0 L -6 6 Z"
                    fill={theme.accent}
                    transform={`translate(${WIDTH / 2 + 20} ${rowY(count)}) rotate(${count % 2 === 0 ? 0 : 180})`}
                />
            )}
            {count < LAPS && position !== null && (
                <Circle cx={LEFT + (RIGHT - LEFT) * position} cy={rowY(count)} r={6} fill={theme.primary} stroke={theme.surface} strokeWidth={2} />
            )}
            <Circle cx={LEFT} cy={rowY(0)} r={4.5} fill={theme.success} />
            <Circle cx={RIGHT} cy={rowY(LAPS - 1)} r={4.5} fill={count >= LAPS ? theme.primary : theme.textSecondary} />
        </Svg>
    );
};
