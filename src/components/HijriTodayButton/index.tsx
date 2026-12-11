import React, { useMemo } from 'react';
import { Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { HijriPalette, RING_FONT } from '@/utils/hijriRing';
import { SPACING, FONT_SIZES } from '@/theme';

interface HijriTodayButtonProps {
    P: HijriPalette;
    label: string;
    /** Home indicator height, so the button clears it */
    bottomInset: number;
    onPress: () => void;
}

export const HijriTodayButton: React.FC<HijriTodayButtonProps> = ({ P, label, bottomInset, onPress }) => {
    const s = useMemo(() => createStyles(P), [P]);

    return (
        <TouchableOpacity style={[s.todayBtn, { bottom: SPACING.lg + bottomInset }]} onPress={onPress} activeOpacity={0.8} accessibilityRole="button">
            <Text style={s.todayBtnTxt}>{label}</Text>
        </TouchableOpacity>
    );
};

const createStyles = (P: HijriPalette) => StyleSheet.create({
    todayBtn: {
        position: 'absolute', alignSelf: 'center', backgroundColor: P.panel,
        borderWidth: 1, borderColor: P.gold, borderRadius: 24,
        paddingVertical: SPACING.sm, paddingHorizontal: SPACING.xl, zIndex: 10,
        ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(8px)' } as any) : {}),
    },
    todayBtnTxt: { color: P.gold, fontSize: FONT_SIZES.small, letterSpacing: 1.5, fontFamily: RING_FONT.latinBold },
});
