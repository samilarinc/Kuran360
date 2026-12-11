import { StyleSheet } from 'react-native';
import { SHADOW } from '@msarinc/ui';
import { FONT_SIZES, SPACING, Theme } from '@/theme';

const BUTTON_SIZE = 36;
const PLAY_BUTTON_SIZE = 44;
const REPEAT_STRIP_HEIGHT = 36;

export const createStyles = (theme: Theme) => StyleSheet.create({
    container: {
        width: '100%',
        backgroundColor: theme.primary,
        ...SHADOW.md,
    },
    audioBar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        paddingVertical: SPACING.sm,
        paddingHorizontal: SPACING.md,
    },
    // Narrow phones: title row on top, controls row below
    audioBarTwoRows: {
        flexDirection: 'column',
        alignItems: 'stretch',
    },
    // Running verse repeat: a thin line above the controls; tap it to change the repeat, ✕ ends it
    repeatStrip: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingLeft: SPACING.md,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: theme.headerText + '33',
    },
    repeatInfo: {
        flex: 1,
        minWidth: 0,
        minHeight: REPEAT_STRIP_HEIGHT,
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.xs,
    },
    repeatText: {
        flexShrink: 1,
        color: theme.headerText,
        fontSize: FONT_SIZES.small,
        fontWeight: '600',
    },
    repeatClose: {
        width: REPEAT_STRIP_HEIGHT + SPACING.sm,
        height: REPEAT_STRIP_HEIGHT,
        alignItems: 'center',
        justifyContent: 'center',
    },
    info: {
        flex: 1,
        minWidth: 0,
        justifyContent: 'center',
        minHeight: PLAY_BUTTON_SIZE,
    },
    infoTwoRows: {
        flex: 0,
        minHeight: 0,
    },
    title: {
        color: theme.headerText,
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
    },
    status: {
        color: theme.headerText,
        fontSize: FONT_SIZES.small,
        opacity: 0.8,
    },
    hint: {
        color: theme.headerText,
        fontSize: FONT_SIZES.small,
        fontWeight: '600',
    },
    controls: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.xs,
    },
    controlsTwoRows: {
        justifyContent: 'space-between',
    },
    iconButton: {
        width: BUTTON_SIZE,
        height: BUTTON_SIZE,
        borderRadius: BUTTON_SIZE / 2,
        backgroundColor: theme.headerText + '20',
        alignItems: 'center',
        justifyContent: 'center',
    },
    iconOff: {
        opacity: 0.5,
    },
    rateButton: {
        minWidth: BUTTON_SIZE + 4,
        height: BUTTON_SIZE,
        borderRadius: BUTTON_SIZE / 2,
        paddingHorizontal: SPACING.xs,
        backgroundColor: theme.headerText + '20',
        alignItems: 'center',
        justifyContent: 'center',
    },
    rateText: {
        color: theme.headerText,
        fontSize: FONT_SIZES.small,
        fontWeight: '700',
    },
    playButton: {
        width: PLAY_BUTTON_SIZE,
        height: PLAY_BUTTON_SIZE,
        borderRadius: PLAY_BUTTON_SIZE / 2,
        backgroundColor: theme.headerText,
        alignItems: 'center',
        justifyContent: 'center',
    },
    // Speed sheet: the header and the rates under it
    rateSheetHeader: {
        paddingTop: SPACING.sm,
        borderBottomColor: theme.border,
    },
    rateSheetBody: {
        paddingHorizontal: SPACING.md,
        paddingTop: SPACING.md,
    },
    // Seven rates share the row: narrow side padding so 0.75x and 1.25x fit on a phone
    rateSegment: {
        paddingHorizontal: 2,
    },
});
