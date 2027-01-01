import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, Alert, StyleSheet, LayoutChangeEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Pause, Play, X } from 'lucide-react-native';
import { ScrollView } from '@/components/Scrollable';
import { AppHeader } from '@/components/AppHeader';
import { guideTarget } from '@/services/guide';
import { AppButton } from '@/components/AppButton';
import { ProgressBar } from '@/components/ProgressBar';
import { OfflinePartGrid, PartCellItem, PartCellState } from '@/components/OfflinePartGrid';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { getReciter } from '@/constants/reciters';
import { useDownloads } from '@/services/downloads';
import {
    audioDownloadKey, cancelAudioQueue, canDownloadWholeReciter, deleteAudioUnit, deleteReciterAudio, downloadAudioUnit,
    loadOfflineAudio, pauseAudioQueue, resumeAudioQueue, useAudioQueue, useOfflineFiles,
} from '@/services/offlineAudio';
import {
    AudioUnit, downloadedBytes, JUZ_NUMBERS, SURAH_NUMBERS, toMb, unitFileIds, unitFraction, unitKey, unitSize,
} from '@/utils/offlineAudioUnits';
import { getSurahNameByNumber } from '@/utils/surahName';
import { FONT_SIZES, SPACING, Theme } from '@/theme';

interface OfflineAudioScreenProps {
    navigation: any;
    reciterId: string;
}

type Tab = 'juz' | 'surah';

const MAX_WIDTH = 560;

/**
 * One reciter's offline downloads: what is on the device of the whole Quran, the 30 juz and the 114 surahs as
 * tiles (tap to download or delete), and the running download with pause and cancel.
 */
export const OfflineAudioScreen: React.FC<OfflineAudioScreenProps> = ({ navigation, reciterId }) => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const reciter = getReciter(reciterId);
    const files = useOfflineFiles(reciterId);
    const queue = useAudioQueue();
    const downloads = useDownloads();
    const [tab, setTab] = useState<Tab>('juz');
    const [gridWidth, setGridWidth] = useState(0);
    const [wholeAllowed, setWholeAllowed] = useState(false);

    useEffect(() => {
        void loadOfflineAudio();
        void canDownloadWholeReciter(reciterId).then(setWholeAllowed);
    }, [reciterId]);

    const mine = queue.reciterId === reciterId;
    const current = mine ? queue.current : null;
    const pending = mine ? queue.pending : [];
    const paused = mine ? queue.paused : [];
    const waitingForWifi = mine && queue.waitingForWifi;

    const unitName = (unit: AudioUnit) =>
        unit.kind === 'all' ? reciter.name
            : unit.kind === 'juz' ? t('offlineAudio.juzName', { number: unit.number })
                : getSurahNameByNumber(t, unit.number);

    const whole = unitSize(reciterId, { kind: 'all' });
    const usedBytes = downloadedBytes(reciterId, files);
    const allDone = files.size > 0 && unitFraction({ kind: 'all' }, files) === 1;

    // Files the running unit is fetching, so the tiles it touches show as downloading
    const currentIds = useMemo(() => (current ? new Set(unitFileIds(current)) : null), [current && unitKey(current)]); // eslint-disable-line react-hooks/exhaustive-deps

    const cellState = (unit: AudioUnit, fraction: number): PartCellState => {
        if (fraction === 1) return 'downloaded';
        if (current && (unitKey(current) === unitKey(unit) || unitFileIds(unit).some(id => currentIds?.has(id)))) return 'downloading';
        if (pending.some(u => unitKey(u) === unitKey(unit))) return 'queued';
        return fraction > 0 ? 'partial' : 'none';
    };

    const items: PartCellItem[] = (tab === 'juz' ? JUZ_NUMBERS : SURAH_NUMBERS).map(number => {
        const unit: AudioUnit = { kind: tab, number };
        const fraction = unitFraction(unit, files);
        const state = cellState(unit, fraction);
        const percent = Math.floor(fraction * 100);
        const name = unitName(unit);
        return {
            key: unitKey(unit),
            number,
            caption: tab === 'surah' ? name : undefined,
            state,
            percent,
            accessibilityLabel: t('offlineAudio.cellA11y', { unit: name, state: t(`offlineAudio.state.${state}`, { percent }) }),
        };
    });

    const start = (unit: AudioUnit) => {
        const result = downloadAudioUnit(reciterId, unit);
        if (result === 'busy') {
            Alert.alert(t('offlineAudio.busyTitle'), t('offlineAudio.busyMessage', { name: getReciter(queue.reciterId ?? reciterId).name }));
        }
    };

    const showDeleteError = (error: unknown) => {
        console.error('Error deleting offline audio:', error);
        Alert.alert(t('common.error'), t('offlineAudio.deleteFailed'));
    };

    const onCellPress = (item: PartCellItem) => {
        const unit: AudioUnit = { kind: tab, number: item.number };
        if (item.state === 'downloaded') {
            Alert.alert(t('offlineAudio.cancelTitle'), t('offlineAudio.deleteUnitMessage', { unit: unitName(unit) }), [
                { text: t('offlineAudio.keep'), style: 'cancel' },
                { text: t('offlineAudio.delete'), style: 'destructive', onPress: () => { deleteAudioUnit(reciterId, unit).catch(showDeleteError); } },
            ]);
        } else if (item.state === 'partial' || item.state === 'none') {
            start(unit);
        }
    };

    const cancel = () => {
        pauseAudioQueue();
        Alert.alert(t('offlineAudio.cancelTitle'), t('offlineAudio.cancelMessage'), [
            { text: t('offlineAudio.keep'), style: 'cancel', onPress: () => { void cancelAudioQueue(false); } },
            { text: t('offlineAudio.delete'), style: 'destructive', onPress: () => { cancelAudioQueue(true).catch(showDeleteError); } },
        ]);
    };

    const deleteAll = () =>
        Alert.alert(t('offlineAudio.cancelTitle'), t('offlineAudio.deleteAllMessage', { name: reciter.name }), [
            { text: t('offlineAudio.keep'), style: 'cancel' },
            { text: t('offlineAudio.delete'), style: 'destructive', onPress: () => { deleteReciterAudio(reciterId).catch(showDeleteError); } },
        ]);

    // Downloading, or held until Wi-Fi: both pause
    const running = !!current || waitingForWifi;
    // While waiting for Wi-Fi the first pending unit is the one held back
    const queuedCount = current ? pending.length : waitingForWifi ? pending.length - 1 : 0;
    const currentState = current ? downloads.get(audioDownloadKey(reciterId, current)) : null;
    const pausedError = paused[0] ? downloads.errorOf(audioDownloadKey(reciterId, paused[0])) : null;
    const totalMb = toMb(whole.bytes);
    const total = whole.exact ? String(totalMb) : t('offlineAudio.approx', { size: totalMb });
    const columns = tab === 'juz' ? (gridWidth >= 480 ? 10 : 6) : (gridWidth >= 480 ? 8 : 5);

    const onGridLayout = (event: LayoutChangeEvent) => setGridWidth(event.nativeEvent.layout.width);

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={reciter.name}
                subtitle={t('offlineAudio.title')}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />
            <ScrollView keepPlace="visit" style={common.flex1} contentContainerStyle={styles.content}>
                <View style={styles.column}>
                    <View ref={guideTarget('offline-audio-summary')} collapsable={false} style={[common.groupCard, styles.summary]}>
                        <View style={[common.rowBetween, common.gapSm]}>
                            <Text style={styles.used}>{t('offlineAudio.usedOfTotal', { used: toMb(usedBytes), total })}</Text>
                            {!allDone && !running && paused.length === 0 && wholeAllowed && (
                                <AppButton title={t('offlineAudio.downloadAll')} size="small" onPress={() => start({ kind: 'all' })} />
                            )}
                        </View>
                        <ProgressBar
                            progress={whole.bytes > 0 ? (usedBytes / whole.bytes) * 100 : 0}
                            height={6}
                            fillColor={current ? theme.accent : theme.primary}
                        />
                        {(current || paused.length > 0 || waitingForWifi) && (
                            <View style={[common.rowBetween, common.gapSm]}>
                                <View style={common.flex1}>
                                    <Text style={common.textStrong} numberOfLines={1}>
                                        {current
                                            ? t('offlineAudio.downloading', { unit: unitName(current) })
                                            : waitingForWifi ? t('offlineAudio.waitingWifi') : t('offlineAudio.paused')}
                                    </Text>
                                    {queuedCount > 0 && (
                                        <Text style={common.smallText}>{t('offlineAudio.queued', { count: queuedCount })}</Text>
                                    )}
                                    {!current && !waitingForWifi && !!pausedError && <Text style={styles.error}>{pausedError}</Text>}
                                </View>
                                {!!currentState?.running && (
                                    <Text style={styles.percent}>{t('downloadPill.percent', { percent: currentState.progress })}</Text>
                                )}
                                <AppButton
                                    icon={running ? <Pause size={16} color={theme.primary} /> : <Play size={16} color={theme.primary} />}
                                    title={running ? t('offlineAudio.pause') : t('offlineAudio.resume')}
                                    variant="outline"
                                    size="small"
                                    onPress={running ? pauseAudioQueue : resumeAudioQueue}
                                />
                                <AppButton
                                    icon={<X size={16} color={theme.error} />}
                                    accessibilityLabel={t('offlineAudio.cancel')}
                                    variant="ghost"
                                    size="small"
                                    onPress={cancel}
                                />
                            </View>
                        )}
                    </View>

                    <View ref={guideTarget('offline-audio-tabs')} collapsable={false} style={common.segmented} accessibilityRole="tablist">
                        {(['juz', 'surah'] as Tab[]).map(value => {
                            const active = tab === value;
                            return (
                                <TouchableOpacity
                                    key={value}
                                    style={[common.segment, active && common.segmentActive]}
                                    onPress={() => setTab(value)}
                                    accessibilityRole="tab"
                                    accessibilityState={{ selected: active }}
                                >
                                    <Text style={[common.segmentText, active && common.segmentTextActive]}>
                                        {t(value === 'juz' ? 'offlineAudio.juzTab' : 'offlineAudio.surahTab')}
                                    </Text>
                                    {active && <View style={common.segmentGilding} />}
                                </TouchableOpacity>
                            );
                        })}
                    </View>

                    <View onLayout={onGridLayout}>
                        {gridWidth > 0 && <OfflinePartGrid items={items} columns={columns} width={gridWidth} onPress={onCellPress} />}
                    </View>

                    {files.size > 0 && (
                        <AppButton title={t('offlineAudio.deleteAll')} variant="danger" onPress={deleteAll} style={styles.deleteAll} />
                    )}
                </View>
            </ScrollView>
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    content: {
        padding: SPACING.md,
        paddingBottom: SPACING.xl,
    },
    column: {
        width: '100%',
        maxWidth: MAX_WIDTH,
        alignSelf: 'center',
        gap: SPACING.lg,
    },
    summary: {
        padding: SPACING.md,
        gap: SPACING.md,
    },
    used: {
        ...common.textStrong,
        fontSize: FONT_SIZES.large,
        fontVariant: ['tabular-nums'],
        flexShrink: 1,
    },
    percent: {
        ...common.smallText,
        fontVariant: ['tabular-nums'],
    },
    error: {
        ...common.smallText,
        color: theme.error,
    },
    deleteAll: {
        alignSelf: 'center',
    },
});
