import React, { useEffect } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppButton } from '@/components/AppButton';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { formatDistance } from '@/services/places';
import { FONT_SIZES, LINE_HEIGHTS, SPACING, Theme } from '@/theme';
import type { Fix, Following } from '@/utils/routeFollowing';
import { durationText, stepText } from '@/utils/routeText';
import { Route, startStep } from '@/utils/routing';
import { StepIcon } from './StepIcon';

interface FollowPanelProps {
    route: Route;
    following: Following | null;
    /** Where the user stands */
    from: Fix | null;
    arrived: boolean;
    /** That the position is rough or gone */
    warning?: string;
    /** Shown for a moment, e.g. that the route changed */
    notice?: string;
    onFinish: () => void;
}

/** On the way: the next thing to do, like a street sign, and what is left */
export const FollowPanel: React.FC<FollowPanelProps> = ({ route, following, from, arrived, warning, notice, onFinish }) => {
    const { t, i18n } = useTranslation();
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const progress = following?.progress;
    // Before the first turn the way to set out counts
    const step = arrived ? route.steps[route.steps.length - 1]
        : progress && progress.metresLeft < route.metres - 10 ? route.steps[progress.nextStep]
            : from ? startStep(route, from) : route.steps[0];
    /** Beside the route: what is left of it and the next turn say nothing until there is a new one */
    const off = !arrived && !!following && following.offSince !== null;
    const ahead = step.kind !== 'start' && progress && !arrived && !off ? progress.metresToNext : 0;

    const sentence = arrived ? t('umrahMap.arrived')
        : off ? t('umrahMap.offRoute')
            : step.kind === 'arrive' ? t('umrahMap.arriving') : stepText(step, route.mode, t, i18n.language);
    // iOS has no live regions
    useEffect(() => {
        if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(sentence);
    }, [sentence]);

    return (
        <>
            <View style={styles.sign}>
                <StepIcon step={step} size={36} color={theme.featuredIcon} />
                <View style={styles.words}>
                    {ahead >= 10 && <Text style={styles.ahead}>{t('umrahMap.then', { distance: formatDistance(ahead, i18n.language) })}</Text>}
                    <Text style={styles.sentence} accessibilityLiveRegion="assertive">{sentence}</Text>
                    {!!notice && <Text style={styles.ahead} accessibilityLiveRegion="polite">{notice}</Text>}
                    {!!warning && <Text style={styles.ahead} accessibilityLiveRegion="polite">{warning}</Text>}
                </View>
            </View>
            <View style={styles.bottom}>
                {!arrived && !off && (
                    <View style={styles.left}>
                        <Text style={styles.time}>{durationText(progress?.secondsLeft ?? route.seconds, t)}</Text>
                        <Text style={styles.ahead}>{t('umrahMap.left', { distance: formatDistance(progress?.metresLeft ?? route.metres, i18n.language) })}</Text>
                    </View>
                )}
                <AppButton title={t('umrahMap.finish')} variant="translucent" onPress={onFinish} textStyle={styles.finish} style={styles.button} />
            </View>
        </>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    sign: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.md,
    },
    words: {
        flex: 1,
    },
    sentence: {
        fontSize: FONT_SIZES.large,
        lineHeight: LINE_HEIGHTS.large,
        fontWeight: '600',
        color: theme.featuredText,
    },
    ahead: {
        fontSize: FONT_SIZES.small,
        lineHeight: LINE_HEIGHTS.small,
        color: theme.featuredMuted,
        fontVariant: ['tabular-nums'],
    },
    bottom: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: SPACING.md,
    },
    left: {
        flexGrow: 1,
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'baseline',
        gap: SPACING.sm,
    },
    time: {
        fontSize: FONT_SIZES.large,
        fontWeight: '700',
        color: theme.featuredText,
        fontVariant: ['tabular-nums'],
    },
    button: {
        minHeight: 44,
        marginLeft: 'auto',
        paddingHorizontal: SPACING.lg,
    },
    finish: {
        color: theme.featuredText,
    },
});
