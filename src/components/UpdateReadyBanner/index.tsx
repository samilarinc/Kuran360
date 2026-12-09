import React from 'react';
import { Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { RefreshCw } from 'lucide-react-native';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { APP_UPDATES_ENABLED, useAppUpdate } from '@/hooks/useAppUpdate';
import { SPACING, RADIUS, Theme } from '@/theme';

/** Shown once a newer version has downloaded in the background: tapping restarts into it */
export const UpdateReadyBanner: React.FC = () => (APP_UPDATES_ENABLED ? <Banner /> : null);

const Banner: React.FC = () => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { isUpdatePending, restart } = useAppUpdate();

    if (!isUpdatePending) return null;
    return (
        <TouchableOpacity style={styles.banner} onPress={restart} activeOpacity={0.85} accessibilityRole="button">
            <RefreshCw size={18} color={theme.primary} />
            <Text style={[common.textStrong, common.flex1]}>{t('appUpdate.ready')}</Text>
            <Text style={styles.action}>{t('appUpdate.restart')}</Text>
        </TouchableOpacity>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    banner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        paddingHorizontal: SPACING.md,
        paddingVertical: SPACING.sm + 2,
        marginBottom: SPACING.md,
        borderRadius: RADIUS.lg,
        borderWidth: 1,
        borderColor: theme.primary,
        backgroundColor: theme.primary + '14',
    },
    action: {
        color: theme.primary,
        fontWeight: '700',
    },
});
