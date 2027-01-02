import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useScreenState } from '@/hooks/useScreenState';
import { View, Text, TouchableOpacity, useWindowDimensions } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Mic, Square, TriangleAlert, FileUp, Boxes } from 'lucide-react-native';
import { AppHeader } from '@/components/AppHeader';
import { ArabicText } from '@/components/ArabicText';
import { DownloadRequired } from '@/components/DownloadRequired';
import { Shamsa } from '@/components/Shamsa';
import { VerseModelManager } from '@/components/VerseModelManager';
import { VoiceBars } from '@/components/VoiceBars';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { useRole } from '@/hooks/useRole';
import { useSpeechModel } from '@/hooks/useSpeechModel';
import { useDownloadData } from '@/hooks/useDownloadData';
import { loadSurah } from '@/data/quranData';
import { getSurahNameByNumber } from '@/utils/surahName';
import { getWordSegments } from '@/utils/arabicText';
import { markMatchedWords, VerseMatch } from '@/utils/verseMatcher';
import {
    FILE_TOO_LARGE,
    matchTranscript,
    MAX_FILE_MB,
    MAX_FILE_SECONDS,
    MAX_RECORDING_SECONDS,
    pickAudioFile,
    prepareVerseIndex,
    Recording,
    speechModel,
    startRecording,
} from '@/services/verseFinder';
import { DEFAULT_MODEL_ID, getVerseModel, offeredModels } from '@/services/verseModels';
import { screenLinkProps } from '@/navigation/webLinks';
import { SPACING } from '@/theme';
import { createStyles, FILE_BUTTON_HEIGHT } from './VerseFinderScreen.styles';
import { guideTarget } from '@/services/guide';

const SHAMSA_SIZE = 300;
/** Makes room for the verses once they are found */
const SHAMSA_SIZE_DONE = 176;

interface VerseFinderScreenProps {
    navigation: any;
    isDataAvailable: boolean;
    /** When the Quick Settings tile opened the page: it starts listening by itself, once per tap */
    listenAt?: number;
}

type Phase = 'idle' | 'recording' | 'recognizing' | 'done';

interface ResultItem extends VerseMatch {
    /** Each verse of the match with its words, flagged when they were heard. */
    verses: { number: number; words: { text: string; matched: boolean }[] }[];
}

export const VerseFinderScreen: React.FC<VerseFinderScreenProps> = ({ navigation, isDataAvailable, listenAt }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { goToSurahVerse } = useNavigationHelpers();
    const { width } = useWindowDimensions();
    const download = useDownloadData({ isDataAvailable });

    const {
        support, activeModel, modelState, modelProgress, modelDownloadError, downloadDefaultModel, loadModel,
        selectedId, downloaded, selectModel, refreshDownloaded,
    } = useSpeechModel();
    const { isTester } = useRole();
    const [phase, setPhase] = useScreenState<Phase>('phase', 'idle');
    const [modelsVisible, setModelsVisible] = useState(false);
    const [elapsed, setElapsed] = useState(0);
    const [error, setError] = useScreenState<string | null>('error', null);
    const [transcript, setTranscript] = useScreenState('transcript', '');
    const [results, setResults] = useScreenState<ResultItem[]>('results', []);
    const [fileTruncated, setFileTruncated] = useScreenState('fileTruncated', false);
    const [listenedAt, setListenedAt] = useScreenState('listenedAt', 0);
    const recordingRef = useRef<Recording | null>(null);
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
            const heard = await speechModel.transcribe(audio);
            // Written down sounds aren't for reading; the found verse shows what was heard
            setTranscript(heard.sounds ? '' : heard.text.trim());
            const matches = await matchTranscript(heard);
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
    }, [loadModel, t, setError, setPhase, setResults, setTranscript]);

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
        await recognizeAudio(audio);
    }, [recognizeAudio, t, setError, setPhase]);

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
        loadModel().catch(() => { /* shown when recognizing */ });
        setPhase('recording');
        setElapsed(0);
        const startedAt = Date.now();
        timerRef.current = setInterval(() => {
            const seconds = Math.floor((Date.now() - startedAt) / 1000);
            setElapsed(seconds);
            if (seconds >= MAX_RECORDING_SECONDS) stopRecording();
        }, 250);
    };

    // Waits for the data and the model; without a model the page stays at its download, as nobody tapped for that
    useEffect(() => {
        if (!listenAt || listenAt === listenedAt || !isDataAvailable || !support?.microphone || !activeModel) return;
        setListenedAt(listenAt);
        if (phase !== 'recording') void handleMicPress();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [listenAt, isDataAvailable, support, activeModel]);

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
        setFileTruncated(picked.truncated);
        await recognizeAudio(picked.audio);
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
            <ScrollView keepPlace="visit" contentContainerStyle={styles.content}>
                {support && !support.secureContext && (
                    <View style={[common.sectionCard, styles.warningCard]}>
                        <TriangleAlert size={20} color={theme.warning} />
                        <Text style={[common.text, common.flex1]}>{t('verseFinder.insecureWarning')}</Text>
                    </View>
                )}

                <View style={[styles.panel, !hasResults && styles.panelTall]}>
                    <TouchableOpacity
                        ref={guideTarget('verse-finder-mic')}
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
                            ref={guideTarget('verse-finder-file')}
                            style={[styles.fileButton, (busy || !activeModel) && common.disabled]}
                            onPress={handlePickFile}
                            disabled={busy || !activeModel}
                            accessibilityRole="button"
                        >
                            <FileUp size={16} color={theme.featuredIcon} />
                            <Text style={styles.fileButtonText}>{t('verseFinder.pickFile')}</Text>
                        </TouchableOpacity>
                    )}
                    {offeredModels(isTester, downloaded).length > 1 && (
                        <TouchableOpacity
                            style={[styles.fileButton, busy && common.disabled]}
                            onPress={() => setModelsVisible(true)}
                            disabled={busy}
                            accessibilityRole="button"
                        >
                            <Boxes size={16} color={theme.featuredIcon} />
                            <Text style={styles.fileButtonText}>
                                {t('verseFinder.status.model')}: {t(`verseFinder.models.${selectedId ?? DEFAULT_MODEL_ID}.name`)}
                            </Text>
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
                visible={modelsVisible}
                onClose={() => setModelsVisible(false)}
                selectedId={selectedId}
                downloaded={downloaded}
                onSelect={selectModel}
                onChanged={refreshDownloaded}
            />
        </SafeAreaView>
    );
};
