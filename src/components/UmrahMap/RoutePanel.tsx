import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp, Navigation } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { RuledChoice } from '@/components/RuledChoice';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { formatDistance } from '@/services/places';
import { FONT_SIZES, SPACING, Theme } from '@/theme';
import { durationText, stepText } from '@/utils/routeText';
import type { Route, TravelMode } from '@/utils/routing';
import { PanelHead } from './PanelHead';
import { StepIcon } from './StepIcon';

const MODES: TravelMode[] = ['foot', 'car'];

interface RoutePanelProps {
    title: string;
    mode: TravelMode;
    onMode: (mode: TravelMode) => void;
    /** Walking round stairs where there is another way */
    fewStairs: boolean;
    onFewStairs: (few: boolean) => void;
    /** Null while it is looked for, 'none' when there is no way */
    route: Route | 'none' | null;
    /** Where the route begins when it isn't at the user's own position */
    from?: string;
    /** Left out when the user isn't on the map and so can't be followed */
    onStart?: () => void;
    onClose: () => void;
}

/** A route before setting out: how long it takes, and every step in words */
export const RoutePanel: React.FC<RoutePanelProps> = ({ title, mode, onMode, fewStairs, onFewStairs, route, from, onStart, onClose }) => {
    const { t, i18n } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const [showsSteps, setShowsSteps] = useState(false);
    const Chevron = showsSteps ? ChevronUp : ChevronDown;

    return (
        <>
            <PanelHead title={title} lines={from ? [from] : undefined} onClose={onClose} />
            <View style={styles.modes} accessibilityLabel={t('umrahMap.mode')}>
                {MODES.map(option => (
                    <RuledChoice key={option} label={t(`umrahMap.modes.${option}`)} selected={option === mode} onPress={() => onMode(option)} />
                ))}
                {mode === 'foot' && (
                    <View style={styles.option}>
                        <RuledChoice label={t('umrahMap.fewStairs')} selected={fewStairs} onPress={() => onFewStairs(!fewStairs)} />
                    </View>
                )}
            </View>
            {mode === 'car' && <Text style={common.smallText}>{t('umrahMap.traffic')}</Text>}
            {route === null ? (
                <ActivityIndicator color={theme.primary} accessibilityLabel={t('umrahMap.calculating')} />
            ) : route === 'none' ? (
                <Text style={common.text} accessibilityLiveRegion="polite">{t(`umrahMap.noRoute.${mode}`)}</Text>
            ) : (
                <>
                    <View style={styles.summary}>
                        <Text style={styles.time}>{durationText(route.seconds, t)}</Text>
                        <Text style={styles.length}>{formatDistance(route.metres, i18n.language)}</Text>
                        <TouchableOpacity
                            style={styles.toggle}
                            onPress={() => setShowsSteps(shown => !shown)}
                            accessibilityRole="button"
                            accessibilityState={{ expanded: showsSteps }}
                        >
                            <Text style={styles.toggleText}>{t('umrahMap.directions')}</Text>
                            <Chevron size={18} color={theme.iconPrimary} />
                        </TouchableOpacity>
                    </View>
                    {fewStairs && route.steps.some(({ kind }) => kind === 'steps' || kind === 'escalator') && (
                        <Text style={common.smallText}>{t('umrahMap.someStairs')}</Text>
                    )}
                    {onStart && (
                        <AppButton title={t('umrahMap.start')} size="large" icon={<Navigation size={20} color={theme.headerText} />} onPress={onStart} />
                    )}
                    {showsSteps && (
                        <View>
                            {route.steps.map((step, i) => (
                                <View key={i} style={[styles.step, i > 0 && common.listRowDivider]}>
                                    <StepIcon step={step} size={20} color={theme.accent} />
                                    <Text style={[common.text, common.flex1]}>{stepText(step, route.mode, t, i18n.language)}</Text>
                                    {step.metres >= 5 && <Text style={[common.smallText, styles.stepLength]}>{formatDistance(step.metres, i18n.language)}</Text>}
                                </View>
                            ))}
                        </View>
                    )}
                </>
            )}
        </>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    modes: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: SPACING.lg,
    },
    option: {
        marginLeft: 'auto',
    },
    summary: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'baseline',
        columnGap: SPACING.md,
    },
    time: {
        fontSize: FONT_SIZES.xlarge,
        fontWeight: '700',
        color: theme.text,
        fontVariant: ['tabular-nums'],
    },
    length: {
        fontSize: FONT_SIZES.medium,
        color: theme.textSecondary,
        fontVariant: ['tabular-nums'],
    },
    toggle: {
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'center',
        gap: SPACING.xs,
        minHeight: 44,
        marginLeft: 'auto',
    },
    toggleText: {
        fontSize: FONT_SIZES.small,
        fontWeight: '600',
        color: theme.iconPrimary,
    },
    step: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        minHeight: 48,
        paddingVertical: SPACING.sm,
    },
    stepLength: {
        fontVariant: ['tabular-nums'],
    },
});
