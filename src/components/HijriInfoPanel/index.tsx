import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, LayoutChangeEvent } from 'react-native';
import { HijriPalette, RING_FONT, ringPanel } from '@/utils/hijriRing';
import { HijriDayInfoRow } from '@/components/HijriDayInfoRow';
import { SPACING } from '@/theme';
import { screenLinkProps } from '@/navigation/webLinks';
import { guideTarget } from '@/services/guide';

interface HijriInfoPanelProps {
    P: HijriPalette;
    width: number;
    dayLabel: string;
    weekdayLabel: string;
    monthLabel: string;
    phaseLabel: string;
    gregLabel: string;
    /** Name of the special day, if the selected day is one */
    eventName?: string;
    /** One line under the special day's name, e.g. when its night begins */
    eventDetail?: string;
    /** The Prophet's life events on this day; tapping one opens the Siyer timeline at it */
    siyerEvents?: { id: string; label: string }[];
    onOpenSiyer?: (eventId: string) => void;
    /** "Not ekle" or "2 not"; tapping it opens the day's notes */
    notesLabel: string;
    onOpenNotes: () => void;
    fDayNum: number;
    fSub: number;
    fSmall: number;
    /** Siyer lines take one line each, when the screen is too short for the full panel */
    compact?: boolean;
    onLayout?: (e: LayoutChangeEvent) => void;
    /** Where the panel goes instead of the top right corner (beside the ring on wide screens) */
    placement?: { left: number; top: number };
}

/** Grows the rows' touch area to about 44pt without making the panel taller */
const ROW_HIT_SLOP = { top: 12, bottom: 12, left: 8, right: 8 };

export const HijriInfoPanel: React.FC<HijriInfoPanelProps> = ({
    P, width, dayLabel, weekdayLabel, monthLabel, phaseLabel, gregLabel, eventName, eventDetail, siyerEvents, onOpenSiyer, notesLabel, onOpenNotes,
    fDayNum, fSub, fSmall, compact, onLayout, placement,
}) => {
    const s = useMemo(() => createStyles(P), [P]);

    return (
        <View ref={guideTarget('hijri-calendar-day')} collapsable={false} style={[s.panelTR, placement ? [s.beside, placement] : s.corner, { width }]} onLayout={onLayout}>
            <View style={s.panelCard}>
                <HijriDayInfoRow
                    P={P}
                    dayLabel={dayLabel}
                    dayLabelFontSize={fDayNum}
                    dayLabelLineHeight={fDayNum * 1.05}
                    weekdayLabel={weekdayLabel}
                    weekdayFontSize={fSmall}
                    monthLabel={monthLabel}
                    monthFontSize={fSub}
                    phaseLabel={phaseLabel}
                    phaseFontSize={fSmall}
                    gregLabel={gregLabel}
                    gregFontSize={fSmall}
                />
                {eventName && (
                    <View style={s.evBox}>
                        <Text style={[s.evName, { fontSize: fSub }]}>{eventName}</Text>
                        {eventDetail && <Text style={[s.evDetail, { fontSize: fSmall }]}>{eventDetail}</Text>}
                    </View>
                )}
                {siyerEvents?.map(event => (
                    <TouchableOpacity key={event.id} style={s.notesRow} onPress={() => onOpenSiyer?.(event.id)} {...screenLinkProps} hitSlop={ROW_HIT_SLOP} accessibilityRole="button">
                        <Text style={[s.siyerText, { fontSize: fSmall }]} numberOfLines={compact ? 1 : 2}>{event.label}</Text>
                    </TouchableOpacity>
                ))}
                <TouchableOpacity style={s.notesRow} onPress={onOpenNotes} hitSlop={ROW_HIT_SLOP} accessibilityRole="button">
                    <Text style={[s.notesText, { fontSize: fSmall }]}>{notesLabel}</Text>
                </TouchableOpacity>
            </View>
        </View>
    );
};

const createStyles = (P: HijriPalette) => StyleSheet.create({
    panelTR: { position: 'absolute', zIndex: 10 },
    corner: { top: SPACING.md, right: SPACING.md, alignItems: 'flex-end' },
    // Beside the ring it leans towards it
    beside: { alignItems: 'flex-start' },
    panelCard: ringPanel(P),
    evBox: { marginTop: SPACING.sm, paddingTop: SPACING.sm, borderTopWidth: 1, borderTopColor: P.line, alignItems: 'center' },
    evName: { color: P.gold, textAlign: 'center', fontFamily: RING_FONT.naskh },
    evDetail: { color: P.muted, textAlign: 'center', marginTop: 2, fontFamily: RING_FONT.latin },
    notesRow: { marginTop: SPACING.sm, paddingTop: SPACING.sm, borderTopWidth: 1, borderTopColor: P.line, alignItems: 'center' },
    notesText: { color: P.goldSoft, fontFamily: RING_FONT.latin },
    siyerText: { color: P.gold, textAlign: 'center', fontFamily: RING_FONT.latin },
});
