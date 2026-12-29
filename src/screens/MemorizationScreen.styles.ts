import { StyleSheet } from 'react-native';
import { SHADOW } from '@msarinc/ui';
import { SPACING, FONT_SIZES, RADIUS, Theme } from '@/theme';
import type { CommonStyles } from '@/contexts/ThemeContext';

const MIC_SIZE = 112;

export const createStyles = (theme: Theme, common: CommonStyles) => {
    return StyleSheet.create({
        content: {
            padding: SPACING.md,
            paddingBottom: SPACING.xl * 2,
            gap: SPACING.md,
        },
        warningCard: {
            ...common.row,
            gap: SPACING.sm,
            borderColor: theme.warning,
            backgroundColor: theme.warning + '14',
        },
        // The current surah's name, tapped to open the picker
        selectionChip: {
            ...common.row,
            alignSelf: 'center',
            gap: SPACING.xs,
        },
        navRow: {
            ...common.rowBetween,
            gap: SPACING.md,
            marginTop: SPACING.md,
            marginBottom: SPACING.sm,
            paddingTop: SPACING.md,
            borderTopWidth: 1,
            borderTopColor: theme.border,
        },
        navCenter: {
            flex: 1,
            alignItems: 'center',
            gap: 2,
        },
        // The auto-advance switch, under the verse navigation
        autoRow: {
            ...common.row,
            gap: SPACING.sm,
            marginTop: SPACING.md,
            paddingTop: SPACING.md,
            borderTopWidth: 1,
            borderTopColor: theme.border,
        },
        liveNotice: {
            gap: SPACING.sm,
            marginTop: SPACING.md,
        },
        liveNoticeArabic: {
            textAlign: 'right',
            writingDirection: 'rtl',
        },
        // "Flawless, moving on" with the button that stays on this verse
        autoNotice: {
            ...common.rowBetween,
            gap: SPACING.sm,
        },
        // Listen and show/hide above the verse, apart from the text below
        verseActions: {
            ...common.rowBetween,
            // Listen, hint and show don't fit one line on a narrow phone
            flexWrap: 'wrap',
            marginBottom: SPACING.md,
        },
        verseArabic: {
            ...common.arabicText,
            fontSize: FONT_SIZES.large,
            lineHeight: FONT_SIZES.large * 1.8,
        },
        hiddenVerse: {
            ...common.subtitle,
            textAlign: 'center',
            paddingVertical: SPACING.lg,
        },
        legendRow: {
            ...common.rowWrap,
            gap: SPACING.md,
            marginTop: SPACING.sm,
        },
        legendItem: {
            ...common.row,
            gap: SPACING.xs,
        },
        legendSwatch: {
            width: 12,
            height: 12,
            borderRadius: RADIUS.sm / 2,
        },
        buttonRow: {
            ...common.rowWrap,
            gap: SPACING.sm,
        },
        transcript: {
            ...common.arabicText,
            fontSize: FONT_SIZES.large,
            lineHeight: FONT_SIZES.large * 1.8,
            textAlign: 'center',
        },
        // Opens the technical details (engine status, model choice)
        infoButton: {
            alignSelf: 'flex-end',
            width: 36,
            height: 36,
            borderRadius: 18,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: theme.border,
            backgroundColor: theme.cardBackground,
        },
        infoButtonActive: {
            borderColor: theme.primary,
        },
        micArea: {
            alignItems: 'center',
            paddingVertical: SPACING.lg,
            gap: SPACING.md,
        },
        micButton: {
            width: MIC_SIZE,
            height: MIC_SIZE,
            borderRadius: MIC_SIZE / 2,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.primary,
            ...SHADOW.md,
        },
        micButtonRecording: {
            backgroundColor: theme.error,
        },
        recordingProgress: {
            alignSelf: 'stretch',
        },
        micHint: {
            ...common.subtitle,
            textAlign: 'center',
        },
    });
};
