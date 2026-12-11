import React, { useMemo } from 'react';
import { Platform, Pressable, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { HijriPalette } from '@/utils/hijriRing';

/** Width of each arrow's tap strip; the ring keeps clear of it */
export const SIDE_ARROW_WIDTH = 48;

const createStyles = (P: HijriPalette) => StyleSheet.create({
    sideArrow: { position: 'absolute', width: SIDE_ARROW_WIDTH, justifyContent: 'center', alignItems: 'center', zIndex: 5, borderRadius: 24 },
    left: { left: 0 },
    right: { right: 0 },
    icon: { opacity: 0.85 },
    // Keyboard focus on web
    focused: Platform.OS === 'web' ? ({ outlineWidth: 2, outlineStyle: 'solid', outlineColor: P.gold, outlineOffset: -4 } as any) : {},
});

interface HijriSideArrowsProps {
    P: HijriPalette;
    /** Centre of the ring and its radius; the arrows span the ring's height beside it */
    cy: number;
    ringR: number;
    onPrev: () => void;
    onNext: () => void;
}

export const HijriSideArrows: React.FC<HijriSideArrowsProps> = ({ P, cy, ringR, onPrev, onNext }) => {
    const { t } = useTranslation();
    const s = useMemo(() => createStyles(P), [P]);
    const box = { top: cy - ringR, height: ringR * 2 };
    // react-native-web adds `focused` to the style callback's state
    const style = (side: object) => (state: { pressed: boolean }) =>
        [s.sideArrow, side, box, (state as { focused?: boolean }).focused && s.focused];

    return (
        <>
            <Pressable style={style(s.left)} onPress={onPrev} accessibilityRole="button" accessibilityLabel={t('hijriCalendar.previousMonth')}>
                <ChevronLeft size={28} color={P.gold} style={s.icon} />
            </Pressable>
            <Pressable style={style(s.right)} onPress={onNext} accessibilityRole="button" accessibilityLabel={t('hijriCalendar.nextMonth')}>
                <ChevronRight size={28} color={P.gold} style={s.icon} />
            </Pressable>
        </>
    );
};
