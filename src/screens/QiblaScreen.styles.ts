import { StyleSheet } from 'react-native';
import { Theme, FONT_SIZES, RADIUS, SPACING } from '@/theme';
import type { CommonStyles } from '@/contexts/ThemeContext';
import { shadow } from '@msarinc/ui';

export const createStyles = (theme: Theme, common: CommonStyles) => {

    return StyleSheet.create({
        infoCard: {
            ...common.card,
            backgroundColor: theme.primary,
            padding: 24,
            alignItems: 'center',
            ...shadow({ opacity: 0.1, radius: 4, offset: { width: 0, height: 2 }, elevation: 4 }),
        },
        infoTitle: {
            fontSize: FONT_SIZES.large,
            fontWeight: 'bold',
            color: theme.headerText,
            marginBottom: 4,
        },
        infoDetail: {
            fontSize: FONT_SIZES.medium,
            color: theme.headerText,
            opacity: 0.9,
        },
        nearNotice: {
            padding: 16,
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: theme.warning,
            backgroundColor: theme.warning + '1A',
        },
        nearNoticeText: {
            fontSize: 15,
            color: theme.text,
            textAlign: 'center',
        },
        compassWrap: {
            alignItems: 'center',
            justifyContent: 'center',
            marginVertical: 24,
        },
        pointer: {
            position: 'absolute',
            top: -10,
            zIndex: 1,
        },
        alignedText: {
            fontSize: 18,
            fontWeight: 'bold',
            color: theme.success,
            textAlign: 'center',
        },
        hintText: {
            fontSize: FONT_SIZES.medium,
            color: theme.textSecondary,
            textAlign: 'center',
        },
        locate: {
            top: SPACING.md,
            right: SPACING.md,
        },
        statusBox: {
            gap: 12,
            alignItems: 'center',
            paddingHorizontal: 16,
        },
    });
};
