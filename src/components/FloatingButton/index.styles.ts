import { StyleSheet } from 'react-native';
import { SHADOW } from '@msarinc/ui';
import { FONT_SIZES, SPACING, Theme, RADIUS } from '@/theme';

export const createStyles = (theme: Theme) => StyleSheet.create({
    // The surah card's green binding with a gilded edge; keeps to the right with or without the download pill beside it
    button: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        minHeight: 46,
        paddingHorizontal: SPACING.md,
        marginLeft: 'auto',
        borderRadius: RADIUS.md,
        backgroundColor: theme.featured,
        borderWidth: 1,
        borderColor: theme.featuredIcon + '80',
        ...SHADOW.md,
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
