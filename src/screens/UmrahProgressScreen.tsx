import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { IhramCard } from '@/components/IhramCard';
import { LapCounterCard, useStartLapTracking } from '@/components/LapCounterCard';
import { TawafDiagram } from '@/components/TawafDiagram';
import { SayDiagram } from '@/components/SayDiagram';
import { UmrahHistory } from '@/components/UmrahHistory';
import { UndoSnackbar } from '@/components/UndoSnackbar';
import { WalkRecorder } from '@/components/WalkRecorder';
import { isOwnerUid } from '@/constants/admin';
import { useRole } from '@/hooks/useRole';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useUmrahProgress } from '@/hooks/useUmrahProgress';
import { LapCounter, removeUmrah } from '@/utils/umrahSteps';
import { EMPTY_PROGRESS, UmrahProgress, updateUmrahProgress } from '@/services/umrahProgress';
import { canTestLapTracking, checkInterruptedTracking, getLapTracking, isLapTrackingSupported, stopLapTracking, subscribeLapTracking } from '@/services/lapTracking';
import { createStyles } from './UmrahProgressScreen.styles';
import { guideTarget } from '@/services/guide';

interface UmrahProgressScreenProps {
    onNavigate: () => void;
    navigation?: any; // Optional for navigation to duas screen
    params?: { showProhibitions?: boolean };
}

export const UmrahProgressScreen: React.FC<UmrahProgressScreenProps> = ({ onNavigate, navigation, params }) => {
    const { common } = useTheme();
    const { t } = useTranslation();
    const { realUser } = useAuth();
    const { isTester } = useRole();
    const canRecordWalks = canTestLapTracking || isTester || isOwnerUid(realUser?.uid);
    // Also follows the laps the automatic counter adds
    const stored = useUmrahProgress();
    const progress = stored ?? EMPTY_PROGRESS;
    const [undo, setUndo] = useState<{ id: number; message: string; restore: () => Promise<unknown> } | null>(null);
    const scroll = useRef<ScrollView>(null);
    const counterY = useRef<Record<LapCounter, number>>({ tawaf: 0, say: 0 });
    const startTracking = useStartLapTracking();
    const tracking = useSyncExternalStore(subscribeLapTracking, getLapTracking, getLapTracking);

    useEffect(() => { void checkInterruptedTracking(); }, []);

    const removeFromHistory = async (finishedAt: number) => {
        let history: UmrahProgress['history'];
        await updateUmrahProgress(current => {
            history = current.history;
            return removeUmrah(current, finishedAt);
        });
        setUndo({ id: Date.now(), message: t('umrahProgressScreen.ihram.removed'), restore: () => updateUmrahProgress(current => ({ ...current, history })) });
    };

    const openDuas = (stage: LapCounter) => navigation && (() => navigation.navigate('UmrahDuas', { stage }));
    const sayTracked = tracking.active && tracking.counter === 'say';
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
            <ScrollView keepPlace="visit" ref={scroll} style={common.contentLarge}>
                {stored && (
                    <View ref={guideTarget('umrah-progress-ihram')} collapsable={false}>
                        <IhramCard
                            progress={stored}
                            params={params}
                            onGoToCounter={counter => scroll.current?.scrollTo({ y: counterY.current[counter], animated: true })}
                            onStartSay={isLapTrackingSupported && !sayTracked ? () => startTracking('say') : undefined}
                            onOpenGuide={topic => navigation?.navigate('UmrahGuide', { topic })}
                            onBegin={() => setUndo(null)}
                            onEnd={(message, before) => setUndo({
                                id: Date.now(),
                                message,
                                restore: async () => {
                                    // A count begun since then belongs to the umrah that goes away again
                                    await stopLapTracking();
                                    await updateUmrahProgress(() => before);
                                },
                            })}
                        />
                    </View>
                )}
                {canRecordWalks && <WalkRecorder />}
                <LapCounterCard
                    counter="tawaf"
                    icon="🕋"
                    progress={progress}
                    renderDiagram={position => <TawafDiagram count={progress.tawafCount} size={diagramWidth} position={position} />}
                    canTryHere={canRecordWalks}
                    onOpenDuas={openDuas('tawaf')}
                    onLayout={e => { counterY.current.tawaf = e.nativeEvent.layout.y; }}
                />
                <LapCounterCard
                    counter="say"
                    icon="🏃‍♂️"
                    progress={progress}
                    renderDiagram={position => (
                        <>
                            <Text style={styles.directionText}>
                                {toMerve ? t('umrahProgressScreen.safaToMerve') : t('umrahProgressScreen.merveToSafa')}
                            </Text>
                            <SayDiagram count={progress.sayCount} width={diagramWidth} position={position} />
                        </>
                    )}
                    canTryHere={canRecordWalks}
                    onOpenDuas={openDuas('say')}
                    onLayout={e => { counterY.current.say = e.nativeEvent.layout.y; }}
                />

                <UmrahHistory umrahs={progress.history ?? []} onRemove={removeFromHistory} />
            </ScrollView>
            {undo && (
                <UndoSnackbar
                    key={undo.id}
                    message={undo.message}
                    actionLabel={t('umrahProgressScreen.ihram.undo')}
                    onAction={() => {
                        void undo.restore();
                        setUndo(null);
                    }}
                    onTimeout={() => setUndo(null)}
                />
            )}
        </SafeAreaView>
    );
};
