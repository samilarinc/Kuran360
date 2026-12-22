import type { MoonPhaseInfo } from '@/utils/hijriCalendar';

/**
 * SVG path of the unlit part of a moon centred on 0,0. The terminator is half an ellipse whose width follows the
 * illumination, so a half moon gets a straight edge. The outer side runs `pad` beyond the limb.
 */
export const moonShadowPath = (r: number, pad: number, { illum, wax }: MoonPhaseInfo): string => {
    const R = r + pad;
    const rx = r * Math.abs(1 - 2 * illum);
    // Waxing moons are lit on the right (northern sky), so their shadow is on the left
    const limbSweep = wax ? 0 : 1;
    const bulgesIntoLight = illum < 0.5;
    const terminatorSweep = bulgesIntoLight === wax ? 0 : 1;
    return `M 0 ${-R} A ${R} ${R} 0 0 ${limbSweep} 0 ${R} L 0 ${r} A ${rx} ${r} 0 0 ${terminatorSweep} 0 ${-r} Z`;
};
