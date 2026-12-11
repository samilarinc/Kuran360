import React, { useMemo } from 'react';
import { Text, TouchableOpacity, View, StyleSheet, Platform } from 'react-native';
import { HijriPalette, RING_FONT } from '@/utils/hijriRing';
import { SPACING, FONT_SIZES } from '@/theme';

interface HijriTodayButtonProps {
    P: HijriPalette;
    label: string;
    accessibilityLabel: string;
    /** Home indicator height, so the button clears it */
    bottomInset: number;
    onPress: () => void;
}

export const HijriTodayButton: React.FC<HijriTodayButtonProps> = ({ P, label, accessibilityLabel, bottomInset, onPress }) => {
    const s = useMemo(() => createStyles(P), [P]);

    return (
        <TouchableOpacity style={[s.todayBtn, { bottom: SPACING.lg + bottomInset }]} onPress={onPress} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={accessibilityLabel}>
            <View style={s.dot} />
            <Text style={s.todayBtnTxt}>{label}</Text>
        </TouchableOpacity>
    );
};

const createStyles = (P: HijriPalette) => StyleSheet.create({
    todayBtn: {
        position: 'absolute', alignSelf: 'center', backgroundColor: P.panel,
        borderWidth: 1, borderColor: P.gold, borderRadius: 24,
        paddingHorizontal: SPACING.xl, zIndex: 10,
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.sm,
        // Same height as the view button beside it, so the two share a centre line
        minHeight: 48,
        ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(8px)' } as any) : {}),
    },
    dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: P.gold },
    todayBtnTxt: { color: P.gold, fontSize: FONT_SIZES.small, fontFamily: RING_FONT.latinBold },
});
