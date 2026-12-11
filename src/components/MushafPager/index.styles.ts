import { StyleSheet } from 'react-native';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';

const TAP_SIZE = 44;
// The page column's measure: on tablets and wide windows the controls stay gathered under the text
const MAX_WIDTH = 560;

export const createStyles = (theme: Theme) => StyleSheet.create({
    // Quiet: on the page color with one hairline above it, so the audio bar below stays the only filled band
    bar: {
        backgroundColor: theme.background,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: theme.border,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        width: '100%',
        maxWidth: MAX_WIDTH,
        alignSelf: 'center',
        paddingHorizontal: SPACING.sm,
        paddingVertical: SPACING.xs,
    },
    // The two outer slots share the leftover width equally, so the folio stays centered whatever they hold; their
    // inner padding keeps a long translation name off the page turns
    side: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: SPACING.sm,
    },
    sideEnd: {
        justifyContent: 'flex-end',
    },
    center: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    iconButton: {
        minWidth: TAP_SIZE,
        height: TAP_SIZE,
        borderRadius: TAP_SIZE / 2,
        alignItems: 'center',
        justifyContent: 'center',
    },
    translationWide: {
        flexShrink: 1,
        flexDirection: 'row',
        gap: SPACING.sm,
        paddingHorizontal: SPACING.sm,
        maxWidth: 200,
    },
    // Keeps its size while a long translation name is cut short
    translationIcon: {
        flexShrink: 0,
    },
    translationText: {
        flexShrink: 1,
        fontSize: FONT_SIZES.small,
        fontWeight: '600',
        color: theme.textSecondary,
    },
    translationTextActive: {
        color: theme.text,
    },
    // Folio: the page number between two short gilded rules, its juz under it
    folio: {
        minWidth: 96,
        minHeight: TAP_SIZE + SPACING.xs,
        paddingHorizontal: SPACING.xs,
        alignItems: 'center',
        justifyContent: 'center',
    },
    folioLine: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
    },
    folioRule: {
        width: 12,
        height: 1,
        backgroundColor: theme.accent,
        opacity: 0.8,
    },
    folioNumber: {
        fontSize: FONT_SIZES.large,
        lineHeight: 24,
        fontWeight: '600',
        color: theme.text,
        fontVariant: ['tabular-nums'],
    },
    folioJuz: {
        fontSize: 11,
        lineHeight: 14,
        color: theme.textSecondary,
    },
    playButton: {
        width: TAP_SIZE,
        height: TAP_SIZE,
        borderRadius: TAP_SIZE / 2,
        backgroundColor: theme.primary,
        alignItems: 'center',
        justifyContent: 'center',
    },
    // The play triangle's weight sits left of its box; nudged so it looks centered in the circle
    playIcon: {
        marginLeft: 2,
    },
    // Jump sheet: page (or surah) number field, then the 30 juz or the 114 surahs
    sheetHeader: {
        paddingTop: SPACING.sm,
        borderBottomColor: theme.border,
    },
    sheetBody: {
        paddingHorizontal: SPACING.md,
        paddingTop: SPACING.md,
    },
    // The surah list scrolls inside the sheet's height cap
    sheetBodyList: {
        flexShrink: 1,
    },
    surahList: {
        flexGrow: 0,
        flexShrink: 1,
    },
    pageField: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        marginBottom: SPACING.lg,
    },
    pageInput: {
        flex: 1,
        minWidth: 0,
        height: TAP_SIZE,
        paddingHorizontal: SPACING.md,
        borderWidth: 1,
        borderColor: theme.border,
        borderRadius: RADIUS.md,
        backgroundColor: theme.surface,
        color: theme.text,
        fontSize: FONT_SIZES.medium,
        fontVariant: ['tabular-nums'],
    },
    goButton: {
        height: TAP_SIZE,
        paddingHorizontal: SPACING.lg,
        borderRadius: RADIUS.md,
        borderWidth: 1,
        borderColor: theme.primary,
        alignItems: 'center',
        justifyContent: 'center',
    },
    goText: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        color: theme.iconPrimary,
    },
    juzGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        rowGap: SPACING.sm,
    },
    juzCell: {
        // Six to a row: segment's flex: 1 would squeeze all 30 into one
        flexGrow: 0,
        flexShrink: 0,
        flexBasis: '15%',
        minHeight: TAP_SIZE,
        borderWidth: 1,
        borderColor: theme.border,
    },
    juzText: {
        fontSize: FONT_SIZES.medium,
        fontVariant: ['tabular-nums'],
    },
});
