import React, { useMemo } from 'react';
import { View, Text, StyleSheet, LayoutChangeEvent } from 'react-native';
import { HijriPalette, RING_FONT, ringPanel } from '@/utils/hijriRing';
import { SPACING } from '@/theme';
import { guideTarget } from '@/services/guide';

interface HijriHeaderPanelProps {
    P: HijriPalette;
    width: number;
    monthAr: string;
    monthLabel: string;
    yearLabel: string;
    gregRange: string;
    fTitle: number;
    fSub: number;
    fSmall: number;
    onLayout?: (e: LayoutChangeEvent) => void;
    /** Where the panel goes instead of the top left corner (beside the ring on wide screens) */
    placement?: { left: number; top: number };
}

export const HijriHeaderPanel: React.FC<HijriHeaderPanelProps> = ({
    P, width, monthAr, monthLabel, yearLabel, gregRange, fTitle, fSub, fSmall, onLayout, placement,
}) => {
    const s = useMemo(() => createStyles(P), [P]);

    return (
        <View ref={guideTarget('hijri-calendar-month')} collapsable={false} style={[s.headerTL, placement ?? s.corner, { width }]} onLayout={onLayout}>
            <Text style={[s.hAr, { fontSize: fTitle, lineHeight: fTitle * 1.3 }]}>{monthAr}</Text>
            <Text style={[s.hLa, { fontSize: fSub }]}>{monthLabel} · {yearLabel}</Text>
            <Text style={[s.hGreg, { fontSize: fSmall }]}>{gregRange}</Text>
        </View>
    );
};

const createStyles = (P: HijriPalette) => StyleSheet.create({
    headerTL: {
        ...ringPanel(P),
        position: 'absolute', zIndex: 10,
        alignItems: 'center',
    },
    corner: { top: SPACING.md, left: SPACING.md },
    hAr: { color: P.gold, marginTop: 6, fontFamily: RING_FONT.calligraphy, textAlign: 'center' },
    hLa: { color: P.text, letterSpacing: 0.5, marginTop: 3, fontFamily: RING_FONT.latin, textAlign: 'center' },
    hGreg: { color: P.muted, marginTop: 3, fontFamily: RING_FONT.latin, textAlign: 'center' },
});
