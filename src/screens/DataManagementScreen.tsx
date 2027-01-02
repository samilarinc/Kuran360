import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Alert, Platform, StyleSheet, TouchableOpacity } from 'react-native';
import { ChevronRight, Wifi } from 'lucide-react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { useRole } from '@/hooks/useRole';
import { guideTarget } from '@/services/guide';
import { SettingItem } from '@/components/SettingItem';
import { useSettings } from '@/contexts/SettingsContext';
import { HAS_VC56_NATIVE } from '@/constants/nativeFeatures';
import { ACTION_WIDTH, DownloadItem } from '@/components/DownloadItem';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { useDataAvailability } from '@/contexts/DataAvailabilityContext';
import {
    clearCachedData,
    CURRENT_VERSION,
    getStoredDataVersion,
    loadAllVerses,
    ProgressCallback,
    VERSES_URL,
} from '@/data/quranData';
import { deleteEdition, downloadEdition, getEdition, isEditionDownloaded, TAFSIR_SOURCES } from '@/services/tafsir';
import { deleteModel, downloadModel, getDownloadedModels, offeredModels, VERSE_MODELS, VerseModelId } from '@/services/verseModels';
import { speechModel } from '@/services/verseFinder';
import { deleteTopicModel, downloadTopicModel, isTopicModelDownloaded, TOPIC_MODEL_SIZE_MB } from '@/services/topicSearch';
import { deleteMap, hasMapUpdate, installMap, MAP_REGIONS, packBytes, STORAGE_FULL, useMapPacks } from '@/services/mapPacks';
import { SPACING, Theme } from '@/theme';
import { DOWNLOAD_KEYS, DownloadTask, useDownloadFinished, useDownloads } from '@/services/downloads';
import { audioDownloadKey, getReciterUsedBytes, loadOfflineAudio, useAudioQueue, useOfflineAudioVersion } from '@/services/offlineAudio';
import { DOWNLOADABLE_RECITERS, formatAudioSize } from '@/utils/offlineAudioUnits';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { screenLinkProps } from '@/navigation/webLinks';

interface DataManagementScreenProps {
    navigation: any;
    /** Opened from the main screen's new data prompt: start the Quran data update right away */
    startDataUpdate?: boolean;
}

const QURAN_KEY = DOWNLOAD_KEYS.quran;
const TOPIC_KEY = DOWNLOAD_KEYS.topic;
const tafsirKey = DOWNLOAD_KEYS.tafsir;
const modelKey = (id: VerseModelId) => DOWNLOAD_KEYS.model(id);

const confirm = (title: string, message: string, confirmLabel: string, cancelLabel: string, onConfirm: () => void) => {
    Alert.alert(title, message, [
        { text: cancelLabel, style: 'cancel' },
        { text: confirmLabel, style: 'destructive', onPress: onConfirm },
    ]);
};

/**
 * Everything the app downloads, in one place: the Quran data (with the translations), the tafsirs and the speech
 * and topic search models. Downloads keep running after the user leaves the screen.
 */
export const DataManagementScreen: React.FC<DataManagementScreenProps> = ({ navigation, startDataUpdate }) => {
    const { common, theme } = useTheme();
    const { t, i18n } = useTranslation();
    const { isDataAvailable, refreshDataAvailability } = useDataAvailability();
    const styles = useThemedStyles(createStyles);

    const [dataVersion, setDataVersion] = useState<string | null>(null);
    const [quranSizeMb, setQuranSizeMb] = useState<number | undefined>();
    const [tafsirs, setTafsirs] = useState<Set<string>>(new Set());
    const [models, setModels] = useState<Set<VerseModelId>>(new Set());
    const [topicModel, setTopicModel] = useState(false);
    const { isTester } = useRole();
    const speechModels = offeredModels(isTester, models);
    const downloads = useDownloads();
    const maps = useMapPacks(true);
    const { goToOfflineAudio } = useNavigationHelpers();
    const { settings, updateSettings } = useSettings();
    useOfflineAudioVersion();
    const audioQueue = useAudioQueue();
    useEffect(() => { void loadOfflineAudio(); }, []);

    const editions = TAFSIR_SOURCES.map(source => ({ source, edition: getEdition(source, i18n.language) }));

    const refresh = useCallback(async () => {
        const [version, tafsirFlags, downloadedModels, topic] = await Promise.all([
            getStoredDataVersion(),
            Promise.all(editions.map(({ edition }) => isEditionDownloaded(edition))),
            getDownloadedModels(),
            isTopicModelDownloaded(),
        ]);
        setDataVersion(version);
        setTafsirs(new Set(editions.filter((_, i) => tafsirFlags[i]).map(({ edition }) => edition)));
        setModels(downloadedModels);
        setTopicModel(topic);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [i18n.language]);

    useEffect(() => {
        void refresh();
        fetch(VERSES_URL, { method: 'HEAD' })
            .then(response => {
                const bytes = Number.parseInt(response.headers.get('content-length') ?? '', 10);
                if (bytes > 0) setQuranSizeMb(Math.round(bytes / 1e6));
            })
            .catch(() => undefined);
    }, [refresh]);

    // A download started here or on another screen ended: re-check what's on the device
    useDownloadFinished(refresh);

    /** Starts a download in the shared store; an error is shown under its item */
    const run = (key: string, task: (onProgress: (fraction: number) => void, signal: AbortSignal) => Promise<void>) => {
        const shared: DownloadTask = (onProgress, signal) =>
            task(fraction => onProgress({ progress: Math.round(fraction * 100) }), signal);
        return downloads.start(key, shared);
    };

    const progressOf = (key: string) => downloads.progressOf(key);
    const errorOf = (key: string) => downloads.errorOf(key);

    // The Quran data replaces the stored copy as a whole; the web app reloads to pick it up
    const updateQuranData = () =>
        run(QURAN_KEY, async onProgress => {
            const progressCallback: ProgressCallback = progress => onProgress(Math.min(0.99, progress / 100));
            await clearCachedData();
            try {
                await loadAllVerses(progressCallback);
            } finally {
                await refreshDataAvailability();
            }
            if (Platform.OS === 'web') {
                setTimeout(() => (globalThis as any).window?.location?.reload(), 500);
            } else {
                Alert.alert(t('settingsScreen.updateData.successTitle'), t('settingsScreen.updateData.successMessage'));
            }
        });

    const confirmQuranUpdate = () =>
        confirm(
            t('settingsScreen.updateData.title'),
            t('settingsScreen.updateData.message'),
            t('settingsScreen.updateData.confirm'),
            t('settingsScreen.updateData.cancel'),
            updateQuranData,
        );

    // Opened from the new data prompt: start right away
    useEffect(() => {
        if (startDataUpdate) void updateQuranData();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const confirmDelete = (name: string, onDelete: () => Promise<void>) =>
        confirm(
            t('dataManagement.deleteTitle'),
            t('dataManagement.deleteMessage', { name }),
            t('dataManagement.delete'),
            t('dataManagement.cancel'),
            async () => {
                // Re-check either way: a failed delete may still have removed part of the files
                try {
                    await onDelete();
                } catch (e) {
                    console.error('Error deleting download:', e);
                } finally {
                    void refresh();
                }
            },
        );

    const quranUpToDate = dataVersion === CURRENT_VERSION;
    const audioSizes = DOWNLOADABLE_RECITERS.map(reciter => getReciterUsedBytes(reciter.id));
    const audioBytes = audioSizes.reduce((sum, bytes) => sum + bytes, 0);
    const sizeText = (bytes: number) => {
        const { unit, size } = formatAudioSize(bytes, i18n.language);
        return t(unit === 'gb' ? 'offlineAudio.sizeGb' : 'offlineAudio.sizeMb', { size });
    };

    // Sizes of what's on the device: the Quran data, each downloaded tafsir and model, and the reciter downloads
    const usedMb = Math.round(audioBytes / 1e6) +
        (isDataAvailable ? quranSizeMb ?? 0 : 0) +
        editions.filter(({ edition }) => tafsirs.has(edition)).reduce((sum, { source }) => sum + source.sizeMb, 0) +
        VERSE_MODELS.filter(m => models.has(m.id)).reduce((sum, m) => sum + m.sizeMb, 0) +
        (topicModel ? TOPIC_MODEL_SIZE_MB : 0) +
        Math.round(Object.values(maps.installed ?? {}).reduce((sum, pack) => sum + packBytes(pack), 0) / 1e6);

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('screenTitles.dataManagement')}
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />

            <ScrollView keepPlace="visit" style={common.flex1} contentContainerStyle={styles.content}>
                <View style={[common.groupCard, styles.usedRow]}>
                    <Text style={[common.textStrong, common.flex1]}>{t('dataManagement.used')}</Text>
                    <Text style={styles.usedSize}>{t('dataManagement.size', { size: usedMb })}</Text>
                </View>

                <View ref={guideTarget('data-management-quran')} collapsable={false}>
                    <Text style={common.groupLabel}>{t('dataManagement.sections.quran')}</Text>
                    <View style={common.groupCard}>
                        <DownloadItem
                            title={t('dataManagement.quran.title')}
                            sizeMb={quranSizeMb}
                            downloaded={isDataAvailable}
                            status={
                                quranUpToDate
                                    ? t('dataManagement.quran.upToDate', { version: CURRENT_VERSION })
                                    : isDataAvailable ? t('dataManagement.quran.updateAvailable') : undefined
                            }
                            progress={progressOf(QURAN_KEY)}
                            error={errorOf(QURAN_KEY)}
                            onDownload={updateQuranData}
                            onUpdate={isDataAvailable && !quranUpToDate ? confirmQuranUpdate : undefined}
                            isLast
                        />
                    </View>
                </View>

                <View ref={guideTarget('data-management-audio')} collapsable={false}>
                    <View style={common.groupHeader}>
                        <Text style={common.groupHeaderLabel}>{t('offlineAudio.section')}</Text>
                        {audioBytes > 0 && <Text style={styles.sectionSize}>{sizeText(audioBytes)}</Text>}
                    </View>
                    <View style={common.groupCard}>
                        {/* The web has no reliable connection type */}
                        {Platform.OS !== 'web' && HAS_VC56_NATIVE && (
                            <SettingItem
                                title={t('offlineAudio.wifiOnly')}
                                value={!!settings.audioDownloadsWifiOnly}
                                onValueChange={audioDownloadsWifiOnly => updateSettings({ audioDownloadsWifiOnly })}
                                icon={<Wifi size={16} color={theme.iconPrimary} />}
                                iconColor={theme.iconPrimary}
                                theme={theme}
                            />
                        )}
                        {DOWNLOADABLE_RECITERS.map((reciter, index) => {
                            const mine = audioQueue.reciterId === reciter.id;
                            const current = mine ? audioQueue.current : null;
                            const progress = current ? downloads.progressOf(audioDownloadKey(reciter.id, current)) : null;
                            const waiting = mine && audioQueue.waitingForWifi;
                            const used = audioSizes[index];
                            return (
                                <TouchableOpacity
                                    key={reciter.id}
                                    style={[styles.audioRow, index < DOWNLOADABLE_RECITERS.length - 1 && styles.divider]}
                                    onPress={() => goToOfflineAudio(reciter.id)} {...screenLinkProps}
                                    accessibilityRole="button"
                                    accessibilityLabel={t('offlineAudio.openOffline', { name: reciter.name })}
                                >
                                    <Text style={[common.text, common.flex1]} numberOfLines={1}>{reciter.name}</Text>
                                    {progress !== null ? (
                                        <Text style={styles.audioMeta}>{t('downloadPill.percent', { percent: progress })}</Text>
                                    ) : waiting ? (
                                        <Text style={styles.audioMeta}>{t('offlineAudio.waitingWifi')}</Text>
                                    ) : used > 0 ? (
                                        <Text style={styles.audioMeta}>{sizeText(used)}</Text>
                                    ) : null}
                                    <ChevronRight size={18} color={theme.textSecondary} />
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                </View>

                <View ref={guideTarget('data-management-tafsir')} collapsable={false}>
                    <Text style={common.groupLabel}>{t('dataManagement.sections.tafsir')}</Text>
                    <View style={common.groupCard}>
                        {editions.map(({ source, edition }, index) => {
                            const key = tafsirKey(edition);
                            const name = t(`tafsir.sources.${source.id}.name`);
                            return (
                                <DownloadItem
                                    key={source.id}
                                    title={name}
                                    description={t(`tafsir.sources.${source.id}.description`)}
                                    sizeMb={source.sizeMb}
                                    downloaded={tafsirs.has(edition)}
                                    progress={progressOf(key)}
                                    error={errorOf(key)}
                                    onDownload={() => run(key, (onProgress, signal) => downloadEdition(edition, source.sizeMb, onProgress, signal))}
                                    onCancel={() => downloads.cancel(key)}
                                    onDelete={() => confirmDelete(name, () => deleteEdition(edition))}
                                    isLast={index === editions.length - 1}
                                />
                            );
                        })}
                    </View>
                </View>

                <View ref={guideTarget('data-management-speech')} collapsable={false}>
                    <Text style={common.groupLabel}>{t('dataManagement.sections.speech')}</Text>
                    <View style={common.groupCard}>
                        {speechModels.map((model, index) => {
                            const key = modelKey(model.id);
                            const name = t(`verseFinder.models.${model.id}.name`);
                            return (
                                <DownloadItem
                                    key={model.id}
                                    title={name}
                                    description={t(model.hearsSounds ? `verseFinder.models.${model.id}.description` : 'dataManagement.speechNote')}
                                    sizeMb={model.sizeMb}
                                    downloaded={models.has(model.id)}
                                    progress={progressOf(key)}
                                    error={errorOf(key)}
                                    onDownload={() => run(key, (onProgress, signal) => downloadModel(model, onProgress, signal))}
                                    onCancel={() => downloads.cancel(key)}
                                    onDelete={() =>
                                        confirmDelete(name, async () => {
                                            if (speechModel.modelId === model.id) speechModel.unload();
                                            await deleteModel(model);
                                        })
                                    }
                                    isLast={index === speechModels.length - 1}
                                />
                            );
                        })}
                    </View>
                </View>

                <View>
                    <Text style={common.groupLabel}>{t('dataManagement.sections.topic')}</Text>
                    <View style={common.groupCard}>
                        <DownloadItem
                            title={t('dataManagement.topic.title')}
                            sizeMb={TOPIC_MODEL_SIZE_MB}
                            downloaded={topicModel}
                            progress={progressOf(TOPIC_KEY)}
                            error={errorOf(TOPIC_KEY)}
                            onDownload={() => run(TOPIC_KEY, downloadTopicModel)}
                            onCancel={() => downloads.cancel(TOPIC_KEY)}
                            onDelete={() => confirmDelete(t('dataManagement.topic.title'), deleteTopicModel)}
                            isLast
                        />
                    </View>
                </View>

                <View>
                    <Text style={common.groupLabel}>{t('dataManagement.sections.maps')}</Text>
                    <View style={common.groupCard}>
                        {MAP_REGIONS.map(({ id, sizeMb }, index) => {
                            const key = DOWNLOAD_KEYS.map(id);
                            const name = t(`umrahMap.regions.${id}`);
                            const pack = maps.installed?.[id] ?? maps.offered[id];
                            const download = () => run(key, (onProgress, signal) => installMap(id, onProgress, signal));
                            const size = Math.round(pack ? packBytes(pack) / 1e6 : sizeMb);
                            const error = errorOf(key);
                            return (
                                <DownloadItem
                                    key={id}
                                    title={name}
                                    sizeMb={size}
                                    downloaded={!!maps.installed?.[id]}
                                    status={hasMapUpdate(maps, id) ? t('dataManagement.quran.updateAvailable') : undefined}
                                    progress={progressOf(key)}
                                    error={error === STORAGE_FULL ? t('umrahMap.storageFull', { size: `${size} MB` }) : error}
                                    onDownload={download}
                                    onUpdate={hasMapUpdate(maps, id) ? download : undefined}
                                    onCancel={() => downloads.cancel(key)}
                                    onDelete={() => confirmDelete(name, () => deleteMap(id))}
                                    isLast={index === MAP_REGIONS.length - 1}
                                />
                            );
                        })}
                    </View>
                </View>
            </ScrollView>
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    content: {
        padding: SPACING.md,
        gap: SPACING.lg,
        paddingBottom: SPACING.xl,
    },
    usedRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingLeft: SPACING.md,
        paddingRight: SPACING.md + ACTION_WIDTH,
        paddingVertical: SPACING.sm + SPACING.xs,
    },
    sectionSize: {
        ...common.smallText,
        fontWeight: '600',
        fontVariant: ['tabular-nums'],
    },
    audioRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        paddingHorizontal: SPACING.md,
        paddingVertical: SPACING.sm + SPACING.xs,
    },
    divider: {
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: theme.border,
    },
    audioMeta: {
        ...common.smallText,
        color: theme.secondary,
        fontVariant: ['tabular-nums'],
    },
    // Lined up with the sizes in the rows below
    usedSize: {
        ...common.textStrong,
        fontVariant: ['tabular-nums'],
        marginLeft: SPACING.sm,
    },
});
