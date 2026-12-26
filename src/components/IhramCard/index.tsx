import React, { useEffect, useState } from 'react';
import { Alert, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ShieldAlert } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { UmrahDuaText } from '@/components/UmrahDuaText';
import { UMRAH_DUAS } from '@/data/umrahDuas';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { allowIhramNotification } from '@/services/ihramNotification';
import { stopLapTracking } from '@/services/lapTracking';
import { UmrahProgress, updateUmrahProgress } from '@/services/umrahProgress';
import { LAPS } from '@/utils/tawafTracker';
import {
    beginUmrah,
    currentStep,
    discardUmrah,
    finishUmrah,
    hasUnfinishedCount,
    isStepDone,
    LAP_KEYS,
    LapCounter,
    missingLaps,
    UMRAH_PROGRESS_STEPS,
    UmrahProgressStep,
} from '@/utils/umrahSteps';
import { IhramProhibitions } from './IhramProhibitions';
import { IhramSheet } from './IhramSheet';
import { createStyles } from './index.styles';

/** The intention, then the talbiyah: the order they are said in */
const READINGS = ['ihram-2', 'ihram-1'].flatMap(id => UMRAH_DUAS.flatMap(c => c.duas).filter(d => d.id === id));

interface IhramCardProps {
    progress: UmrahProgress;
    /** The route's: a new object with every opening, so the same link works again on the open screen */
    params?: { showProhibitions?: boolean };
    onGoToCounter: (counter: LapCounter) => void;
    /** Starts the automatic counter; missing while it is on and where there is none */
    onStartSay?: () => void;
    onOpenGuide: (topic: 'prohibitions' | 'problems') => void;
    /** An umrah began: an undo still on offer would bring back the one before */
    onBegin: () => void;
    /** The umrah was closed; `before` is what an undo puts back */
    onEnd: (message: string, before: UmrahProgress) => void;
}

/** Entering ihram, the steps up to the haircut, and leaving it */
export const IhramCard: React.FC<IhramCardProps> = ({ progress, params, onGoToCounter, onStartSay, onOpenGuide, onBegin, onEnd }) => {
    const { theme, common } = useTheme();
    const { t, i18n } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const [sheet, setSheet] = useState<'reading' | 'prohibitions' | 'missing' | null>(null);
    const closeSheet = () => setSheet(null);

    useEffect(() => {
        if (params?.showProhibitions) setSheet('prohibitions');
    }, [params]);

    const step = currentStep(progress);
    const missing = missingLaps(progress);

    const begin = async (keepCounts: boolean) => {
        onBegin();
        if (!keepCounts && progress.tawafCount + progress.sayCount > 0) await stopLapTracking();
        await updateUmrahProgress(current => beginUmrah(current, Date.now(), keepCounts));
        await allowIhramNotification();
        setSheet('reading');
    };
    const enter = () => {
        if (!hasUnfinishedCount(progress)) {
            void begin(false);
            return;
        }
        Alert.alert(
            t('umrahProgressScreen.ihram.unfinishedTitle'),
            t('umrahProgressScreen.ihram.unfinishedCounts', { tawaf: progress.tawafCount, say: progress.sayCount }),
            [
                { text: t('common.cancel'), style: 'cancel' },
                { text: t('umrahProgressScreen.ihram.startOver'), onPress: () => begin(false) },
                { text: t('umrahProgressScreen.ihram.keepCounts'), onPress: () => begin(true) },
            ],
        );
    };

    const end = async (change: (current: UmrahProgress) => UmrahProgress, message: string) => {
        closeSheet();
        await stopLapTracking();
        let before = progress;
        const after = await updateUmrahProgress(current => {
            before = current;
            return change(current);
        });
        if (!after.isIhram && before.isIhram) onEnd(message, before);
    };
    const finish = () => end(current => finishUmrah(current, Date.now()), t('umrahProgressScreen.ihram.saved'));
    const discard = () => end(discardUmrah, t('umrahProgressScreen.ihram.notSaved'));
    const leave = () => (missing.length > 0 ? setSheet('missing') : finish());

    const setTalbiyahDone = () => {
        closeSheet();
        void updateUmrahProgress(current => ({ ...current, talbiyahDone: true }));
    };
    const togglePrayer = () => updateUmrahProgress(current => ({ ...current, prayerDone: !current.prayerDone }));
    const completeLaps = (counter: LapCounter) => {
        void stopLapTracking(counter);
        void updateUmrahProgress(current => ({ ...current, [LAP_KEYS[counter]]: LAPS, [`${counter}Uncertain`]: false }));
    };
    const openGuide = (topic: 'prohibitions' | 'problems') => {
        closeSheet();
        onOpenGuide(topic);
    };

    if (!progress.isIhram) {
        return (
            <AppButton
                title={t('umrahProgressScreen.ihram.enter')}
                onPress={enter}
                size="large"
                style={styles.enter}
                textStyle={styles.enterText}
            />
        );
    }

    const actions: Record<UmrahProgressStep, { label: string; onPress: () => void }> = {
        talbiyah: { label: t('umrahProgressScreen.ihram.read'), onPress: () => setSheet('reading') },
        tawaf: { label: t('umrahProgressScreen.ihram.goToCounter'), onPress: () => onGoToCounter('tawaf') },
        prayer: { label: t('umrahProgressScreen.ihram.prayerDone'), onPress: togglePrayer },
        say: {
            label: t(`umrahProgressScreen.ihram.${onStartSay ? 'startSay' : 'goToCounter'}`),
            onPress: () => {
                onGoToCounter('say');
                // Only as the step to do now: touched ahead of its time it just shows the counter
                if (step === 'say') onStartSay?.();
            },
        },
        haircut: { label: t('umrahProgressScreen.ihram.leave'), onPress: leave },
    };
    const stepName = (id: UmrahProgressStep) => t(`umrahProgressScreen.ihram.steps.${id}`);
    const at = UMRAH_PROGRESS_STEPS.indexOf(step);
    const laps = step === 'tawaf' || step === 'say' ? progress[LAP_KEYS[step]] : null;

    return (
        <View style={styles.card}>
            <View style={styles.head}>
                <Text style={styles.title}>{t('umrahProgressScreen.ihram.active')}</Text>
                {progress.ihramStartedAt && (
                    <Text style={styles.since}>
                        {new Date(progress.ihramStartedAt).toLocaleString(i18n.language, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}
                    </Text>
                )}
            </View>

            <View style={styles.path}>
                {UMRAH_PROGRESS_STEPS.map((id, i) => {
                    const done = isStepDone(progress, id);
                    const current = id === step;
                    return (
                        <TouchableOpacity
                            key={id}
                            style={styles.node}
                            onPress={actions[id].onPress}
                            activeOpacity={0.7}
                            accessibilityRole="button"
                            accessibilityLabel={stepName(id)}
                            accessibilityState={{ checked: done, selected: current }}
                        >
                            <View style={styles.markRow}>
                                <View style={[styles.line, i > 0 && (i <= at ? styles.lineWalked : styles.lineAhead)]} />
                                <View style={[common.diamondMark, styles.mark, done && styles.markDone, current && styles.markCurrent]} />
                                <View style={[styles.line, i < UMRAH_PROGRESS_STEPS.length - 1 && (i < at ? styles.lineWalked : styles.lineAhead)]} />
                            </View>
                            <Text style={[styles.nodeText, current && styles.nodeTextCurrent]}>{stepName(id)}</Text>
                        </TouchableOpacity>
                    );
                })}
            </View>

            <View style={styles.now}>
                <Text style={styles.nowText}>{stepName(step)}</Text>
                {laps !== null && <Text style={styles.nowText}>{laps} / {LAPS}</Text>}
            </View>
            <TouchableOpacity style={styles.action} onPress={actions[step].onPress} activeOpacity={0.8} accessibilityRole="button">
                <Text style={styles.actionText}>{actions[step].label}</Text>
            </TouchableOpacity>

            <View style={styles.foot}>
                <TouchableOpacity style={styles.footButton} onPress={() => setSheet('prohibitions')} activeOpacity={0.7} accessibilityRole="button">
                    <ShieldAlert size={18} color={theme.featuredIcon} />
                    <Text style={styles.footText}>{t('umrahGuideScreen.topics.prohibitions.title')}</Text>
                </TouchableOpacity>
                {step !== 'haircut' && (
                    <TouchableOpacity style={styles.footButton} onPress={leave} activeOpacity={0.7} accessibilityRole="button">
                        <Text style={styles.footText}>{t('umrahProgressScreen.ihram.leaveEarly')}</Text>
                    </TouchableOpacity>
                )}
            </View>

            <IhramSheet
                title={t('umrahProgressScreen.ihram.readingTitle')}
                visible={sheet === 'reading'}
                onClose={closeSheet}
                footer={!progress.talbiyahDone && (
                    <AppButton title={t('umrahProgressScreen.ihram.talbiyahDone')} onPress={setTalbiyahDone} style={styles.sheetButton} />
                )}
            >
                {READINGS.map(dua => (
                    <View key={dua.id}>
                        <Text style={styles.readingTitle}>{t(`umrahDuasScreen.duas.${dua.id}.title`)}</Text>
                        <UmrahDuaText dua={dua} />
                    </View>
                ))}
            </IhramSheet>

            <IhramSheet
                title={t('umrahGuideScreen.topics.prohibitions.title')}
                visible={sheet === 'prohibitions'}
                onClose={closeSheet}
                footer={
                    <AppButton
                        title={t('umrahProgressScreen.ihram.accident')}
                        onPress={() => openGuide('prohibitions')}
                        variant="outline"
                        style={styles.sheetButton}
                    />
                }
            >
                <IhramProhibitions />
            </IhramSheet>

            <IhramSheet
                title={missing.length > 0 ? t('umrahProgressScreen.ihram.missingTitle') : stepName('haircut')}
                visible={sheet === 'missing'}
                onClose={closeSheet}
                footer={
                    <>
                        <AppButton
                            title={t('umrahProgressScreen.ihram.leave')}
                            onPress={finish}
                            disabled={missing.length > 0}
                            style={styles.sheetButton}
                        />
                        <View style={styles.sheetLinks}>
                            <AppButton
                                title={t('umrahGuideScreen.topics.problems.title')}
                                onPress={() => openGuide('problems')}
                                variant="ghost"
                                style={styles.sheetLink}
                            />
                            <AppButton
                                title={t('umrahProgressScreen.ihram.discard')}
                                onPress={discard}
                                variant="ghost"
                                style={styles.sheetLink}
                                textStyle={{ color: theme.error }}
                            />
                        </View>
                    </>
                }
            >
                {(['tawaf', 'say'] as const).map((counter, i) => (
                    <View key={counter} style={[styles.missingRow, i > 0 && common.listRowDivider]}>
                        <View style={common.flex1}>
                            <Text style={common.textStrong}>{stepName(counter)}</Text>
                            <Text style={styles.missingCount}>{progress[LAP_KEYS[counter]]} / {LAPS}</Text>
                        </View>
                        {missing.includes(counter) && (
                            <AppButton
                                title={t('umrahProgressScreen.ihram.lapsDone')}
                                onPress={() => completeLaps(counter)}
                                variant="outline"
                                style={styles.missingButton}
                            />
                        )}
                    </View>
                ))}
            </IhramSheet>
        </View>
    );
};
