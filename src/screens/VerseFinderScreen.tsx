import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useScreenScroll, useScreenState } from '@/hooks/useScreenState';
import { View, Text, TouchableOpacity, useWindowDimensions } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Mic, Square, Play, RotateCcw, Boxes, TriangleAlert, FileUp, Info } from 'lucide-react-native';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { ArabicText } from '@/components/ArabicText';
import { DownloadRequired } from '@/components/DownloadRequired';
import { Shamsa } from '@/components/Shamsa';
import { VoiceBars } from '@/components/VoiceBars';
import { VerseModelManager } from '@/components/VerseModelManager';
import { SpeechStatusRows, getSpeechEngineRows } from '@/components/SpeechStatusRows';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { useSpeechModel } from '@/hooks/useSpeechModel';
import { useDownloadData } from '@/hooks/useDownloadData';
import { loadSurah } from '@/data/quranData';
import { getSurahNameByNumber } from '@/utils/surahName';
import { getWordSegments } from '@/utils/arabicText';
import { markMatchedWords, VerseMatch } from '@/utils/verseMatcher';
import {
    FILE_TOO_LARGE,
    getPeakLevel,
    matchTranscript,
    MAX_FILE_MB,
    MAX_FILE_SECONDS,
    MAX_RECORDING_SECONDS,
    pickAudioFile,
    prepareVerseIndex,
    playRecording,
    Recording,
    speechModel,
    startRecording,
} from '@/services/verseFinder';
import { DEFAULT_MODEL_ID, getVerseModel, VerseModelId } from '@/services/verseModels';
import { screenLinkProps } from '@/navigation/webLinks';
import { SPACING } from '@/theme';
import { createStyles, FILE_BUTTON_HEIGHT } from './VerseFinderScreen.styles';

const SHAMSA_SIZE = 300;
/** Makes room for the verses once they are found */
const SHAMSA_SIZE_DONE = 176;

interface VerseFinderScreenProps {
    navigation: any;
    isDataAvailable: boolean;
}

type Phase = 'idle' | 'recording' | 'recognizing' | 'done';

interface ResultItem extends VerseMatch {
    /** Each verse of the match with its words, flagged when they were heard. */
    verses: { number: number; words: { text: string; matched: boolean }[] }[];
}

export const VerseFinderScreen: React.FC<VerseFinderScreenProps> = ({ navigation, isDataAvailable }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { goToSurahVerse } = useNavigationHelpers();
    const { width } = useWindowDimensions();
    const download = useDownloadData({ isDataAvailable });

    const {
        support, downloaded, selectedId, activeModel, modelState, modelProgress, modelDownloadError,
        refreshDownloaded, downloadDefaultModel, loadModel, selectModel,
    } = useSpeechModel();
    const [managerVisible, setManagerVisible] = useState(false);
    const [phase, setPhase] = useScreenState<Phase>('phase', 'idle');
    const [elapsed, setElapsed] = useState(0);
    const [error, setError] = useScreenState<string | null>('error', null);
    const [transcript, setTranscript] = useScreenState('transcript', '');
    const [inferenceMs, setInferenceMs] = useScreenState<number | null>('inferenceMs', null);
    const [results, setResults] = useScreenState<ResultItem[]>('results', []);
    const [lastAudio, setLastAudio] = useScreenState<Float32Array | null>('lastAudio', null);
    const [playing, setPlaying] = useState(false);
    const [fileTruncated, setFileTruncated] = useScreenState('fileTruncated', false);
    // Engine status, model choice and recording tools stay behind the info button
    const [detailsVisible, setDetailsVisible] = useState(false);
    const recordingRef = useRef<Recording | null>(null);
    const scroll = useScreenScroll();
    // A recording or check cut short by leaving the screen doesn't come back half done
    useEffect(() => {
        if (phase === 'recording' || phase === 'recognizing') setPhase(transcript ? 'done' : 'idle');
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const startingRef = useRef(false);
    const unmountedRef = useRef(false);

    useEffect(() => {
        unmountedRef.current = false;
        return () => {
            unmountedRef.current = true;
            if (timerRef.current) clearInterval(timerRef.current);
            recordingRef.current?.cancel();
        };
    }, []);

    useEffect(() => {
        if (isDataAvailable) prepareVerseIndex().catch(() => { /* retried when matching */ });
    }, [isDataAvailable]);

    const recognizeAudio = useCallback(async (audio: Float32Array) => {
        setPhase('recognizing');
        setError(null);
        setTranscript('');
        setResults([]);
        try {
            await loadModel();
            const { text, ms } = await speechModel.transcribe(audio);
            setTranscript(text.trim());
            setInferenceMs(ms);
            const matches = await matchTranscript(text);
            const items = await Promise.all(matches.map(async match => {
                const surah = await loadSurah(match.surahNumber);
                const verses = match.ranges.map(range => {
                    const verse = surah?.verses[range.verse - 1];
                    const words = verse ? getWordSegments(verse).map(segment => segment.arabic) : [];
                    const matched = markMatchedWords(words, range);
                    return { number: range.verse, words: words.map((wordText, i) => ({ text: wordText, matched: matched[i] })) };
                });
                return { ...match, verses };
            }));
            setResults(items);
        } catch (e: any) {
            setError(t('verseFinder.errors.recognition', { message: String(e?.message ?? e) }));
        } finally {
            setPhase('done');
        }
    }, [loadModel, t, setError, setInferenceMs, setPhase, setResults, setTranscript]);

    const recognize = useCallback(async (recording: Recording) => {
        setPhase('recognizing');
        let audio: Float32Array;
        try {
            audio = await recording.stop();
        } catch (e: any) {
            setError(t('verseFinder.errors.recognition', { message: String(e?.message ?? e) }));
            setPhase('done');
            return;
        }
        setLastAudio(audio);
        await recognizeAudio(audio);
    }, [recognizeAudio, t, setError, setLastAudio, setPhase]);

    const stopRecording = useCallback(() => {
        if (timerRef.current) clearInterval(timerRef.current);
        timerRef.current = null;
        const recording = recordingRef.current;
        recordingRef.current = null;
        if (recording) void recognize(recording);
    }, [recognize]);

    const handleMicPress = async () => {
        if (phase === 'recording') {
            stopRecording();
            return;
        }
        if (phase === 'recognizing' || startingRef.current) return;
        if (!activeModel) {
            downloadDefaultModel();
            return;
        }
        setError(null);
        setTranscript('');
        setResults([]);
        setFileTruncated(false);
        startingRef.current = true;
        let recording: Recording;
        try {
            recording = await startRecording();
        } catch {
            if (!unmountedRef.current) setError(t('verseFinder.errors.microphone'));
            return;
        } finally {
            startingRef.current = false;
        }
        // The screen was left while the mic was starting: don't keep it live
        if (unmountedRef.current) {
            recording.cancel();
            return;
        }
        recordingRef.current = recording;
        if (timerRef.current) clearInterval(timerRef.current);
        // Start the model while the user is reciting, so it's ready when they stop
        loadModel().catch(() => { /* shown in the status card */ });
        setPhase('recording');
        setElapsed(0);
        const startedAt = Date.now();
        timerRef.current = setInterval(() => {
            const seconds = Math.floor((Date.now() - startedAt) / 1000);
            setElapsed(seconds);
            if (seconds >= MAX_RECORDING_SECONDS) stopRecording();
        }, 250);
    };

    const handlePickFile = async () => {
        setError(null);
        let picked;
        try {
            picked = await pickAudioFile();
        } catch (e: any) {
            setError(t(e?.message === FILE_TOO_LARGE ? 'verseFinder.errors.fileTooLarge' : 'verseFinder.errors.fileUnreadable', { size: MAX_FILE_MB }));
            return;
        }
        if (!picked) return;
        setLastAudio(picked.audio);
        setFileTruncated(picked.truncated);
        await recognizeAudio(picked.audio);
    };

    const handleSelectModel = (id: VerseModelId) => {
        selectModel(id);
        setInferenceMs(null);
    };

    const handlePlay = async () => {
        if (!lastAudio || playing) return;
        setPlaying(true);
        try {
            await playRecording(lastAudio);
        } finally {
            setPlaying(false);
        }
    };

    const header = (
        <AppHeader
            title={t('verseFinder.title')}
            showBackButton={true}
            onBackPress={() => navigation.goBack()}
            showHomeButton={true}
            onHomePress={() => navigation.navigate('Main')}
        />
    );

    if (!isDataAvailable) {
        return (
            <SafeAreaView edges={['left', 'right']} style={common.container}>
                {header}
                <DownloadRequired
                    title={t('verseFinder.downloadTitle')}
                    description={t('verseFinder.downloadDescription')}
                    totalBytes={download.totalBytes}
                    downloading={download.downloading}
                    downloadProgress={download.downloadProgress}
                    downloadStatus={download.downloadStatus}
                    downloadedBytes={download.downloadedBytes}
                    onDownloadPress={download.handleDownloadData}
                />
            </SafeAreaView>
        );
    }

    // Without a model the mic downloads it first
    const canRecord = !!support?.microphone && support.worker && modelProgress === null;
    const busy = phase === 'recording' || phase === 'recognizing' || modelState.status === 'loading';
    const ok = theme.success;
    const warn = theme.warning;
    const bad = theme.error;
    const muted = theme.textSecondary;
    const peakPercent = lastAudio ? Math.round(getPeakLevel(lastAudio) * 100) : 0;

    const statusRows = [
        ...getSpeechEngineRows(t, theme, activeModel, modelState),
        {
            label: t('verseFinder.status.microphone'),
            color: !support ? muted : support.microphone ? ok : bad,
            value: t(!support ? 'verseFinder.status.checking' : support.microphone ? 'verseFinder.status.yes' : 'verseFinder.status.no'),
        },
        ...(lastAudio
            ? [{
                label: t('verseFinder.status.recording'),
                // Under ~5% peak the microphone most likely recorded silence
                color: peakPercent < 5 ? bad : peakPercent < 20 ? warn : ok,
                value: t(`verseFinder.status.recordingLevel.${peakPercent < 5 ? 'silent' : peakPercent < 20 ? 'quiet' : 'good'}`),
            }]
            : []),
        ...(inferenceMs !== null
            ? [{ label: t('verseFinder.status.lastRun'), color: ok, value: t('verseFinder.status.seconds', { value: (inferenceMs / 1000).toFixed(1) }) }]
            : []),
    ];

    const getLevel = recordingRef.current?.getLevel;
    // The medallion makes room only for verses that were found
    const hasResults = phase === 'done' && results.length > 0;
    const shamsaSize = hasResults ? SHAMSA_SIZE_DONE : Math.min(SHAMSA_SIZE, width - SPACING.md * 4);

    const micHint = !activeModel
        ? modelProgress !== null
            ? t('verseFinder.modelDownload.progress', { percent: modelProgress })
            : t('verseFinder.noModel', { size: getVerseModel(DEFAULT_MODEL_ID).sizeMb })
        : phase === 'recording'
            ? t('verseFinder.listening')
            : phase === 'recognizing'
                ? modelState.status === 'loading' ? t('verseFinder.loadingModel') : t('verseFinder.recognizing')
                : t('verseFinder.tapToStart');

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            {header}
            <ScrollView {...scroll} contentContainerStyle={styles.content}>
                {support && !support.secureContext && (
                    <View style={[common.sectionCard, styles.warningCard]}>
                        <TriangleAlert size={20} color={theme.warning} />
                        <Text style={[common.text, common.flex1]}>{t('verseFinder.insecureWarning')}</Text>
                    </View>
                )}

                {detailsVisible && (
                    <View style={common.sectionCard}>
                        <Text style={[common.sectionLabel, common.mbSm]}>{t('verseFinder.status.title')}</Text>
                        <SpeechStatusRows rows={statusRows} />
                        {modelState.status === 'error' && <Text style={[common.smallText, common.mtSm]}>{modelState.message}</Text>}
                        <View style={[styles.buttonRow, common.mtMd]}>
                            <AppButton
                                title={t('verseFinder.manageModels')}
                                icon={<Boxes size={16} color={activeModel ? theme.primary : theme.headerText} />}
                                variant={activeModel ? 'outline' : 'primary'}
                                size="small"
                                onPress={() => setManagerVisible(true)}
                                disabled={busy}
                            />
                            {lastAudio && (
                                <>
                                    <AppButton
                                        title={playing ? t('verseFinder.playing') : t('verseFinder.playRecording')}
                                        icon={<Play size={16} color={theme.primary} />}
                                        variant="outline"
                                        size="small"
                                        onPress={handlePlay}
                                        disabled={playing || phase === 'recording'}
                                    />
                                    <AppButton
                                        title={t('verseFinder.rerun')}
                                        icon={<RotateCcw size={16} color={theme.primary} />}
                                        variant="outline"
                                        size="small"
                                        onPress={() => recognizeAudio(lastAudio)}
                                        disabled={busy || !activeModel}
                                    />
                                </>
                            )}
                        </View>
                    </View>
                )}

                <View style={[styles.panel, !hasResults && styles.panelTall]}>
                    <TouchableOpacity
                        style={styles.infoButton}
                        onPress={() => setDetailsVisible(v => !v)}
                        accessibilityRole="button"
                        accessibilityLabel={t('verseFinder.details')}
                        accessibilityState={{ expanded: detailsVisible }}
                    >
                        <Info size={20} color={detailsVisible ? theme.featuredIcon : theme.featuredMuted} />
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={!canRecord && modelProgress === null && common.disabled}
                        onPress={handleMicPress}
                        disabled={!canRecord || phase === 'recognizing'}
                        activeOpacity={0.85}
                        accessibilityRole="button"
                        accessibilityLabel={phase === 'recording' ? t('verseFinder.stop') : t('verseFinder.start')}
                    >
                        <Shamsa
                            size={shamsaSize}
                            state={phase === 'recording' ? 'listening' : phase === 'recognizing' ? 'searching' : 'still'}
                            progress={modelProgress ?? (phase === 'recording' ? (elapsed / MAX_RECORDING_SECONDS) * 100 : 0)}
                            getLevel={getLevel}
                        >
                            {phase === 'recording'
                                ? <Square size={shamsaSize * 0.11} color={theme.featured} fill={theme.featured} />
                                : <Mic size={shamsaSize * 0.16} color={theme.featured} />}
                        </Shamsa>
                    </TouchableOpacity>
                    {phase === 'done' && !error && !!transcript ? (
                        <View>
                            <Text style={styles.heardLabel}>{t('verseFinder.heard')}</Text>
                            <ArabicText style={styles.transcript}>{transcript}</ArabicText>
                        </View>
                    ) : (
                        <Text style={styles.micHint}>{support && !support.microphone ? t('verseFinder.errors.unsupported') : micHint}</Text>
                    )}
                    {modelDownloadError && <Text style={styles.panelNote}>{t('verseFinder.modelDownload.error', { message: modelDownloadError })}</Text>}
                    {/* The bars take the file button's place, so nothing moves when listening starts */}
                    {phase === 'recording' && getLevel ? (
                        <VoiceBars getLevel={getLevel} height={FILE_BUTTON_HEIGHT} color={theme.featuredIcon} />
                    ) : (
                        <TouchableOpacity
                            style={[styles.fileButton, (busy || !activeModel) && common.disabled]}
                            onPress={handlePickFile}
                            disabled={busy || !activeModel}
                            accessibilityRole="button"
                        >
                            <FileUp size={16} color={theme.featuredIcon} />
                            <Text style={styles.fileButtonText}>{t('verseFinder.pickFile')}</Text>
                        </TouchableOpacity>
                    )}
                </View>

                {!!error && <Text style={[common.note, common.textCenter]}>{error}</Text>}

                {phase === 'done' && !error && (
                    <>
                        {fileTruncated && (
                            <Text style={[common.smallText, common.textCenter]}>{t('verseFinder.fileTruncated', { seconds: MAX_FILE_SECONDS })}</Text>
                        )}
                        {results.length === 0 ? (
                            <Text style={[common.subtitle, common.textCenter]}>{t('verseFinder.noMatch')}</Text>
                        ) : (
                            results.map((result, i) => (
                                <TouchableOpacity
                                    key={`${result.surahNumber}:${result.fromVerse}`}
                                    style={i === 0 ? styles.bestResult : common.sectionCard}
                                    onPress={() => goToSurahVerse(result.surahNumber, result.fromVerse - 1)} {...screenLinkProps}
                                    activeOpacity={0.8}
                                >
                                    <View style={common.rowBetween}>
                                        <Text style={i === 0 ? styles.bestTitle : [common.textStrong, common.flex1]}>
                                            {getSurahNameByNumber(t, result.surahNumber)}{' '}
                                            {result.toVerse > result.fromVerse
                                                ? t('verseFinder.verseRange', { from: result.fromVerse, to: result.toVerse })
                                                : t('verseFinder.verse', { verse: result.fromVerse })}
                                        </Text>
                                        <Text style={i === 0 ? styles.panelNote : common.smallText}>{t('verseFinder.match', { percent: Math.round(result.score * 100) })}</Text>
                                    </View>
                                    {result.verses.map(verse => (
                                        <View key={verse.number}>
                                            {result.verses.length > 1 && (
                                                <Text style={[i === 0 ? styles.panelNote : common.smallText, common.mtSm]}>{t('verseFinder.verse', { verse: verse.number })}</Text>
                                            )}
                                            <ArabicText style={i === 0 ? styles.bestArabic : styles.resultArabic} numberOfLines={i === 0 ? undefined : 2}>
                                                {verse.words.map((word, w) => (
                                                    <Text key={w} style={i === 0 ? word.matched && styles.bestMatchedWord : word.matched ? styles.matchedWord : styles.unmatchedWord}>
                                                        {word.text}{' '}
                                                    </Text>
                                                ))}
                                            </ArabicText>
                                        </View>
                                    ))}
                                </TouchableOpacity>
                            ))
                        )}
                    </>
                )}
            </ScrollView>

            <VerseModelManager
                visible={managerVisible}
                onClose={() => setManagerVisible(false)}
                selectedId={selectedId}
                downloaded={downloaded}
                onSelect={handleSelectModel}
                onChanged={refreshDownloaded}
            />
        </SafeAreaView>
    );
};
