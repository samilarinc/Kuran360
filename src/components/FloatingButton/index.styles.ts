import { StyleSheet } from 'react-native';
import { SHADOW } from '@msarinc/ui';
import { FONT_SIZES, SPACING, Theme, RADIUS } from '@/theme';

export const createStyles = (theme: Theme) => StyleSheet.create({
    // The surah card's green binding with a gilded edge; keeps to the right with or without the download pill beside it
    surface: {
        flexDirection: 'row',
        alignItems: 'center',
        marginLeft: 'auto',
        borderRadius: RADIUS.md,
        backgroundColor: theme.featured,
        borderWidth: 1,
        borderColor: theme.featuredIcon + '80',
        ...SHADOW.md,
    },
    part: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        minHeight: 46,
        paddingHorizontal: SPACING.md,
    },
    rule: {
        width: 1,
        alignSelf: 'stretch',
        marginVertical: SPACING.sm,
        backgroundColor: theme.featuredIcon + '80',
    },
    label: {
        color: theme.featuredText,
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
    },
    minutes: {
        color: theme.featuredMuted,
        fontSize: FONT_SIZES.medium,
        fontVariant: ['tabular-nums'],
    },
});
