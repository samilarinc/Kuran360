import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Alert, View, Text, useWindowDimensions } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { LocateFixed, Square } from 'lucide-react-native';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { IhramCard } from '@/components/IhramCard';
import { TawafDiagram } from '@/components/TawafDiagram';
import { SayDiagram } from '@/components/SayDiagram';
import { UmrahHistory } from '@/components/UmrahHistory';
import { UndoSnackbar } from '@/components/UndoSnackbar';
import { WalkRecorder } from '@/components/WalkRecorder';
import { isAdminUid } from '@/constants/admin';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useUmrahProgress } from '@/hooks/useUmrahProgress';
import { LAPS } from '@/utils/tawafTracker';
import { LapCounter, removeUmrah } from '@/utils/umrahSteps';
import { EMPTY_PROGRESS, loadUmrahProgress, UmrahProgress, updateUmrahProgress } from '@/services/umrahProgress';
import {
    canTestTawafTracking,
    checkInterruptedTracking,
    getTawafTracking,
    isTawafTrackingSupported,
    noteLapAddedByHand,
    noteLapRemovedByHand,
    startTawafTracking,
    stopTawafTracking,
    subscribeTawafTracking,
} from '@/services/tawafTracking';
import { createStyles } from './UmrahProgressScreen.styles';

interface UmrahProgressScreenProps {
    onNavigate: () => void;
    navigation?: any; // Optional for navigation to duas screen
    params?: { showProhibitions?: boolean };
}

export const UmrahProgressScreen: React.FC<UmrahProgressScreenProps> = ({ onNavigate, navigation, params }) => {
    const { theme, common } = useTheme();
    const { t, i18n } = useTranslation();
    const { realUser } = useAuth();
    const canRecordWalks = canTestTawafTracking || isAdminUid(realUser?.uid);
    // Also follows the laps the tawaf counter adds
    const stored = useUmrahProgress();
    const progress = stored ?? EMPTY_PROGRESS;
    const [undo, setUndo] = useState<{ id: number; message: string; restore: (current: UmrahProgress) => UmrahProgress } | null>(null);
    const scroll = useRef<ScrollView>(null);
    const counterY = useRef<Record<LapCounter, number>>({ tawaf: 0, say: 0 });
    const tracking = useSyncExternalStore(subscribeTawafTracking, getTawafTracking, getTawafTracking);

    useEffect(() => { checkInterruptedTracking(); }, []);

    const changeCount = (key: 'tawafCount' | 'sayCount', by: 1 | -1) =>
        updateUmrahProgress(current => ({ ...current, [key]: Math.max(0, Math.min(LAPS, current[key] + by)) }));

    const incrementTawaf = async () => {
        noteLapAddedByHand();
        const { tawafCount } = await changeCount('tawafCount', 1);
        if (tawafCount >= LAPS) stopTawafTracking();
    };
    const decrementTawaf = () => {
        noteLapRemovedByHand();
        return changeCount('tawafCount', -1);
    };
    const startTracking = async (aroundHere = false) => {
        const { tawafCount, tawafChangedAt } = await loadUmrahProgress();
        if (tawafCount === 0 || tawafCount >= LAPS) {
            startTawafTracking(0, aroundHere);
            return;
        }
        const time = tawafChangedAt && new Date(tawafChangedAt).toLocaleString(i18n.language, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
        Alert.alert(t('tawafTracking.unfinishedTitle'), time ? t('tawafTracking.lastLap', { time }) : undefined, [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('tawafTracking.newTawaf'), onPress: () => startTawafTracking(0, aroundHere) },
            { text: t('tawafTracking.continueFrom', { count: tawafCount }), onPress: () => startTawafTracking(tawafCount, aroundHere) },
        ]);
    };
    const incrementSay = () => changeCount('sayCount', 1);
    const decrementSay = () => changeCount('sayCount', -1);
    const removeFromHistory = async (finishedAt: number) => {
        let history: UmrahProgress['history'];
        await updateUmrahProgress(current => {
            history = current.history;
            return removeUmrah(current, finishedAt);
        });
        setUndo({ id: Date.now(), message: t('umrahProgressScreen.ihram.removed'), restore: current => ({ ...current, history }) });
    };

    const trackingText = tracking.error
        ? t(tracking.error === 'far' ? 'tawafTracking.status.far' : `tawafTracking.errors.${tracking.error}`)
        : tracking.active ? t(`tawafTracking.status.${tracking.status}`) : null;
    const checkCount = isTawafTrackingSupported && progress.tawafUncertain && (tracking.active || progress.tawafCount > 0) && tracking.error !== 'interrupted';

    const styles = useThemedStyles(createStyles);
    const { width } = useWindowDimensions();
    const diagramWidth = Math.min(width - 96, 300);
    // Odd walks go from Safa to Marwa; after the seventh the direction stays on that last one
    const toMerve = Math.min(progress.sayCount, 6) % 2 === 0;

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('screenTitles.umrahProgress')}
                showBackButton={true}
                onBackPress={onNavigate}
                showHomeButton={true}
                onHomePress={onNavigate}
            />
            <ScrollView ref={scroll} style={common.contentLarge}>
                {stored && (
                    <IhramCard
                        progress={stored}
                        params={params}
                        onGoToCounter={counter => scroll.current?.scrollTo({ y: counterY.current[counter], animated: true })}
                        onOpenGuide={topic => navigation?.navigate('UmrahGuide', { topic })}
                        onBegin={() => setUndo(null)}
                        onEnd={(message, before) => setUndo({ id: Date.now(), message, restore: () => ({ ...before }) })}
                    />
                )}
                {canRecordWalks && <WalkRecorder />}
                {/* Tawaf Progress */}
                <View style={styles.progressCard} onLayout={e => { counterY.current.tawaf = e.nativeEvent.layout.y; }}>
                    <View style={[common.row, common.mbMd]}>
                        <Text style={styles.icon}>🕋</Text>
                        <Text style={[common.titleLarge, common.mb0]}>{t('umrahProgressScreen.tawaf')}</Text>
                    </View>
                    <TawafDiagram count={progress.tawafCount} size={diagramWidth} position={tracking.active ? tracking.position : null} />
                    <Text style={styles.progressCount}>
                        {progress.tawafCount} / 7
                    </Text>
                    <View style={[common.row, common.gapMd]}>
                        <AppButton
                            title="−"
                            onPress={decrementTawaf}
                            variant="outline"
                            shape="circle"
                            size="large"
                            style={styles.adjustButton}
                            textStyle={styles.adjustButtonText}
                        />
                        <AppButton
                            title="+"
                            onPress={incrementTawaf}
                            variant="outline"
                            shape="circle"
                            size="large"
                            style={styles.adjustButton}
                            textStyle={styles.adjustButtonText}
                        />
                    </View>
                    {isTawafTrackingSupported && (
                        <AppButton
                            title={t(tracking.active ? 'tawafTracking.stop' : 'tawafTracking.start')}
                            icon={tracking.active
                                ? <Square size={16} color={theme.primary} fill={theme.primary} />
                                : <LocateFixed size={18} color={theme.headerText} />}
                            onPress={() => (tracking.active ? stopTawafTracking() : startTracking())}
                            variant={tracking.active ? 'outline' : 'primary'}
                            style={common.mtMd}
                        />
                    )}
                    {canTestTawafTracking && !tracking.active && (
                        <AppButton
                            title={t('tawafTracking.testHere')}
                            onPress={() => startTracking(true)}
                            variant="ghost"
                            size="small"
                            style={common.mtSm}
                        />
                    )}
                    {trackingText && <Text style={[common.text, common.textCenter, common.mtSm]}>{trackingText}</Text>}
                    {checkCount && <Text style={[common.text, common.textCenter, common.mtSm]}>{t('tawafTracking.checkCount')}</Text>}
                    {navigation && (
                        <AppButton
                            title={t('umrahProgressScreen.tawafDuas')}
                            onPress={() => navigation.navigate('UmrahDuas')}
                            variant="ghost"
                            style={styles.duaLink}
                            textStyle={common.textAccent}
                        />
                    )}
                </View>

                {/* Sa'y Progress */}
                <View style={styles.progressCard} onLayout={e => { counterY.current.say = e.nativeEvent.layout.y; }}>
                    <View style={[common.row, common.mbMd]}>
                        <Text style={styles.icon}>🏃‍♂️</Text>
                        <Text style={[common.titleLarge, common.mb0]}>{t('umrahProgressScreen.say')}</Text>
                    </View>
                    <Text style={styles.directionText}>
                        {toMerve ? t('umrahProgressScreen.safaToMerve') : t('umrahProgressScreen.merveToSafa')}
                    </Text>
                    <SayDiagram count={progress.sayCount} width={diagramWidth} />
                    <Text style={styles.progressCount}>
                        {progress.sayCount} / 7
                    </Text>
                    <View style={[common.row, common.gapMd]}>
                        <AppButton
                            title="−"
                            onPress={decrementSay}
                            variant="outline"
                            shape="circle"
                            size="large"
                            style={styles.adjustButton}
                            textStyle={styles.adjustButtonText}
                        />
                        <AppButton
                            title="+"
                            onPress={incrementSay}
                            variant="outline"
                            shape="circle"
                            size="large"
                            style={styles.adjustButton}
                            textStyle={styles.adjustButtonText}
                        />
                    </View>
                    {navigation && (
                        <AppButton
                            title={t('umrahProgressScreen.sayDuas')}
                            onPress={() => navigation.navigate('UmrahDuas')}
                            variant="ghost"
                            style={styles.duaLink}
                            textStyle={common.textAccent}
                        />
                    )}
                </View>

                <UmrahHistory umrahs={progress.history ?? []} onRemove={removeFromHistory} />
            </ScrollView>
            {undo && (
                <UndoSnackbar
                    key={undo.id}
                    message={undo.message}
                    actionLabel={t('umrahProgressScreen.ihram.undo')}
                    onAction={() => {
                        updateUmrahProgress(undo.restore);
                        setUndo(null);
                    }}
                    onTimeout={() => setUndo(null)}
                />
            )}
        </SafeAreaView>
    );
};
