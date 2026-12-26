import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from 'lucide-react-native';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useUmrahProgress } from '@/hooks/useUmrahProgress';
import { screenLinkProps } from '@/navigation/webLinks';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';
import { LAPS } from '@/utils/tawafTracker';
import { currentStep, LAP_KEYS } from '@/utils/umrahSteps';

/** The main menu's card while in ihram: the step to do now, leading to the umrah progress screen */
export const IhramHomeCard: React.FC<{ onPress: () => void }> = ({ onPress }) => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const progress = useUmrahProgress();
    if (!progress?.isIhram) return null;

    const step = currentStep(progress);
    return (
        <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.85} accessibilityRole="button" {...screenLinkProps}>
            <View style={styles.icon}>
                <View style={[common.diamondMark, styles.mark]} />
            </View>
            <View style={common.flex1}>
                <Text style={styles.title}>{t('umrahProgressScreen.ihram.active')}</Text>
                <Text style={styles.step}>{t(`umrahProgressScreen.ihram.steps.${step}`)}</Text>
            </View>
            {(step === 'tawaf' || step === 'say') && <Text style={styles.count}>{progress[LAP_KEYS[step]]} / {LAPS}</Text>}
            <ChevronRight size={20} color={theme.textSecondary} />
        </TouchableOpacity>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    // The three months card's paper with a gilded edge
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.md,
        minHeight: 64,
        padding: SPACING.md,
        marginBottom: SPACING.lg,
        borderRadius: RADIUS.lg,
        backgroundColor: theme.cardBackground,
        borderWidth: 1,
        borderColor: theme.featuredIcon + '80',
    },
    icon: {
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.featured,
    },
    mark: {
        width: 16,
        height: 16,
        borderWidth: 4,
        borderColor: theme.featuredIcon,
    },
    title: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '700',
        color: theme.text,
    },
    step: {
        fontSize: FONT_SIZES.small + 1,
        color: theme.textSecondary,
    },
    count: {
        fontSize: FONT_SIZES.large,
        fontWeight: '700',
        fontVariant: ['tabular-nums'],
        color: theme.text,
    },
});
