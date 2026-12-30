import React, { ReactNode, useSyncExternalStore } from 'react';
import { Alert, LayoutChangeEvent, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { LocateFixed, Square } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import {
    beginLapsAtStart,
    changeLapsByHand,
    getLapTracking,
    isLapTrackingSupported,
    startLapTracking,
    stopLapTracking,
    subscribeLapTracking,
} from '@/services/lapTracking';
import { loadUmrahProgress, UmrahProgress } from '@/services/umrahProgress';
import { LAPS } from '@/utils/tawafTracker';
import { LAP_KEYS, LapCounter } from '@/utils/umrahSteps';
import { createStyles } from './index.styles';
import { guideTarget } from '@/services/guide';

/** Starts counting, after asking what to do with laps already on the counter. */
export const useStartLapTracking = () => {
    const { t, i18n } = useTranslation();
    return async (counter: LapCounter, aroundHere = false) => {
        const progress = await loadUmrahProgress();
        const count = progress[LAP_KEYS[counter]];
        const cancel = { text: t('common.cancel'), style: 'cancel' } as const;
        const startNew = { text: t(`lapTracking.${counter}.startNew`), onPress: () => { void startLapTracking(counter, 0, aroundHere); } };
        // In ihram a finished count is a step of this umrah
        if (count >= LAPS && progress.isIhram) {
            Alert.alert(t(`lapTracking.${counter}.finished`), undefined, [cancel, startNew]);
            return;
        }
        if (count === 0 || count >= LAPS) {
            void startLapTracking(counter, 0, aroundHere);
            return;
        }
        const changedAt = progress[`${counter}ChangedAt`];
        const time = changedAt && new Date(changedAt).toLocaleString(i18n.language, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
        Alert.alert(t(`lapTracking.${counter}.unfinished`), time ? t('lapTracking.lastLap', { time }) : undefined, [
            cancel,
            startNew,
            { text: t('lapTracking.continueFrom', { count }), onPress: () => { void startLapTracking(counter, count, aroundHere); } },
        ]);
    };
};

interface LapCounterCardProps {
    counter: LapCounter;
    progress: UmrahProgress;
    icon: string;
    /** `position` as in LapTracking, null while this one isn't being counted. */
    renderDiagram: (position: number | null) => ReactNode;
    canTryHere: boolean;
    onOpenDuas?: () => void;
    onLayout: (event: LayoutChangeEvent) => void;
}

/** The laps of a tawaf or a sa'y: counted by hand or, on phones, by itself */
export const LapCounterCard: React.FC<LapCounterCardProps> = ({ counter, progress, icon, renderDiagram, canTryHere, onOpenDuas, onLayout }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const startTracking = useStartLapTracking();
    const { counter: tracked, ...tracking } = useSyncExternalStore(subscribeLapTracking, getLapTracking, getLapTracking);
    const active = tracking.active && tracked === counter;
    const error = tracked === counter ? tracking.error : null;
    const count = progress[LAP_KEYS[counter]];

    const { status } = tracking;
    let text: string | null = null;
    if (error) text = t(error === 'far' ? 'lapTracking.status.far' : `lapTracking.errors.${error}`);
    else if (active) text = t(status === 'beforeStart' ? `lapTracking.${counter}.beforeStart` : `lapTracking.status.${status}`);
    const checkCount = isLapTrackingSupported && progress[`${counter}Uncertain`] && (active || count > 0) && error !== 'interrupted';

    return (
        <View style={styles.progressCard} onLayout={onLayout}>
            <View style={[common.row, common.mbMd]}>
                <Text style={styles.icon}>{icon}</Text>
                <Text style={[common.titleLarge, common.mb0]}>{t(`umrahProgressScreen.${counter}`)}</Text>
            </View>
            {renderDiagram(active ? tracking.position : null)}
            <Text style={styles.progressCount}>
                {count} / {LAPS}
            </Text>
            <View
                ref={counter === 'tawaf' ? guideTarget('umrah-progress-laps') : undefined}
                collapsable={counter === 'tawaf' ? false : undefined}
                style={[common.row, common.gapMd]}
            >
                {([['−', -1], ['+', 1]] as const).map(([sign, by]) => (
                    <AppButton
                        key={sign}
                        title={sign}
                        onPress={() => changeLapsByHand(counter, by)}
                        variant="outline"
                        shape="circle"
                        size="large"
                        style={styles.adjustButton}
                        textStyle={styles.adjustButtonText}
                    />
                ))}
            </View>
            {active && tracking.canBegin && status !== 'far' && (
                <AppButton title={t(`lapTracking.${counter}.atStart`)} onPress={beginLapsAtStart} style={common.mtMd} />
            )}
            {isLapTrackingSupported && (
                <AppButton
                    title={t(active ? 'lapTracking.stop' : 'lapTracking.start')}
                    icon={active
                        ? <Square size={16} color={theme.primary} fill={theme.primary} />
                        : <LocateFixed size={18} color={theme.headerText} />}
                    onPress={() => (active ? stopLapTracking(counter) : startTracking(counter))}
                    variant={active ? 'outline' : 'primary'}
                    style={common.mtMd}
                />
            )}
            {canTryHere && isLapTrackingSupported && !active && (
                <AppButton
                    title={t('lapTracking.testHere')}
                    onPress={() => startTracking(counter, true)}
                    variant="ghost"
                    size="small"
                    style={common.mtSm}
                />
            )}
            {!!text && <Text style={[common.text, common.textCenter, common.mtSm]}>{text}</Text>}
            {checkCount && <Text style={[common.text, common.textCenter, common.mtSm]}>{t('lapTracking.checkCount')}</Text>}
            {onOpenDuas && (
                <AppButton
                    title={t(`umrahProgressScreen.${counter}Duas`)}
                    onPress={onOpenDuas}
                    variant="ghost"
                    style={styles.duaLink}
                    textStyle={common.textAccent}
                />
            )}
        </View>
    );
};
