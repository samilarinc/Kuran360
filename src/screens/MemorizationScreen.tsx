import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Mic, Square, Play, RotateCcw, Boxes, TriangleAlert, ChevronLeft, ChevronRight, Eye, EyeOff, ChevronDown, Flag, Volume2, Lightbulb, Info, ChevronsLeft, AudioLines } from 'lucide-react-native';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { ArabicText } from '@/components/ArabicText';
import { DownloadRequired } from '@/components/DownloadRequired';
import { MemorizationAttempt, MemorizationSummary } from '@/components/MemorizationSummary';
import { ProgressBar } from '@/components/ProgressBar';
import { ModernSwitch } from '@/components/ModernSwitch';
import { VerseSwipeStage } from '@/components/VerseSwipeStage';
import { LETTER_WRONG_COLOR, RecitedVerse } from '@/components/RecitedVerse';
import { MemorizationSelection, SurahVersePickerModal } from '@/components/SurahVersePickerModal';
import { VerseModelManager } from '@/components/VerseModelManager';
import { SpeechStatusRows, getSpeechEngineRows } from '@/components/SpeechStatusRows';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useDownloadData } from '@/hooks/useDownloadData';
import { useLiveRecitation } from '@/hooks/useLiveRecitation';
import { useSpeechRecognizer } from '@/hooks/useSpeechRecognizer';
import { getSurahsList, loadSurah } from '@/data/quranData';
import { getSurahName } from '@/utils/surahName';
import { getWordSegments } from '@/utils/arabicText';
import { checkRecitation, isFlawless, WordResult, WordStatus } from '@/utils/recitationCheck';
import { toSkeleton } from '@/utils/verseMatcher';
import { isLiveRecitationSupported, LIVE_MODEL_MB } from '@/services/liveRecitationEngine';
import { MAX_RECORDING_SECONDS } from '@/services/verseFinder';
import type { LiveRecitation } from '@/utils/liveRecitation';
import { loadMemorizationSession, saveMemorizationSession } from '@/services/memorizationSession';
import { createStyles as createFinderStyles } from './VerseFinderScreen.styles';
import { createStyles } from './MemorizationScreen.styles';

interface MemorizationScreenProps {
    navigation: any;
    isDataAvailable: boolean;
}

/** How long a correctly read verse stays on screen before auto-advance moves on. */
const AUTO_ADVANCE_MS = 1500;

const versesOf = (selection: MemorizationSelection): number[] =>
    Array.from({ length: selection.toVerse - selection.fromVerse + 1 }, (_, i) => selection.fromVerse + i);

export const MemorizationScreen: React.FC<MemorizationScreenProps> = ({ navigation, isDataAvailable }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    // The microphone button and its hint are shared with the verse finder
    const micStyles = useThemedStyles(createFinderStyles);
    const download = useDownloadData({ isDataAvailable });
    const surahs = getSurahsList();

    const [selection, setSelection] = useState<MemorizationSelection>({ surahNumber: 1, scope: 'single', fromVerse: 1, toVerse: 1 });
    const [verseNumber, setVerseNumber] = useState(1);
    // Verses still to recite in a sequential session; "retry mistakes" narrows it to the ones that went wrong
    const [queue, setQueue] = useState<number[]>([]);
    const [attempts, setAttempts] = useState<Record<number, MemorizationAttempt>>({});
    const [finished, setFinished] = useState(false);
    // A flawless read is about to move on (the countdown is running)
    const [autoAdvance, setAutoAdvance] = useState(false);
    // The user's switch: move on by itself after a flawless read
    const [autoAdvanceEnabled, setAutoAdvanceEnabled] = useState(true);
    // Follow the recitation word by word across verses instead of checking one recording per verse (web only)
    const [liveMode, setLiveMode] = useState(false);
    // The current verse's words while it is being followed
    const [liveWords, setLiveWords] = useState<WordResult[] | null>(null);
    const [liveHeardNothing, setLiveHeardNothing] = useState(false);
    // The saved session is loaded before anything is shown or saved
    const [restored, setRestored] = useState(false);
    const [pickerVisible, setPickerVisible] = useState(false);
    const [words, setWords] = useState<string[]>([]);
    const [revealed, setRevealed] = useState(false);
    // How many of the verse's first words the hint button has shown
    const [hintCount, setHintCount] = useState(0);
    const [managerVisible, setManagerVisible] = useState(false);
    // Speech engine details and model choice stay behind the info button
    const [detailsVisible, setDetailsVisible] = useState(false);
    const sequential = selection.scope !== 'single';
    const surahVerseCount = surahs.find(s => s.number === selection.surahNumber)?.verseCount ?? 0;
    const current = useRef({ words, verseNumber, sequential, hintCount, autoAdvanceEnabled, surahVerseCount });
    current.current = { words, verseNumber, sequential, hintCount, autoAdvanceEnabled, surahVerseCount };

    useEffect(() => {
        void loadMemorizationSession().then(saved => {
            if (saved?.selection && saved.verseNumber) {
                setSelection(saved.selection);
                setVerseNumber(saved.verseNumber);
                setQueue(saved.queue ?? []);
                setAttempts(saved.attempts ?? {});
                setFinished(!!saved.finished);
            }
            if (typeof saved?.autoAdvance === 'boolean') setAutoAdvanceEnabled(saved.autoAdvance);
            setLiveMode(isLiveRecitationSupported && !!saved?.liveMode);
            setRestored(true);
        });
    }, []);

    useEffect(() => {
        if (!restored) return;
        void saveMemorizationSession({ selection, verseNumber, queue, attempts, finished, autoAdvance: autoAdvanceEnabled, liveMode });
    }, [restored, selection, verseNumber, queue, attempts, finished, autoAdvanceEnabled, liveMode]);

    const handleTranscript = useCallback((text: string) => {
        const { words: verseWords, verseNumber: verse, sequential: inSession, hintCount: hints, autoAdvanceEnabled: auto, surahVerseCount: lastVerse } = current.current;
        // Nothing usable was heard (silence, noise): there's nothing to mark
        if (toSkeleton(text).length === 0) {
            setAttempts(({ [verse]: _, ...rest }) => rest);
            return;
        }
        const result = checkRecitation(verseWords, text);
        setAttempts(previous => ({ ...previous, [verse]: { result, transcript: text, hints } }));
        // A single verse moves on to the next verse of the surah; a session to its next verse or the summary
        if (auto && isFlawless(result) && (inSession || verse < lastVerse)) setAutoAdvance(true);
    }, []);

    const recognizer = useSpeechRecognizer(handleTranscript);
    const { support, activeModel, modelState, phase, elapsed, error, lastAudio, playing, canRecord, busy, modelProgress, modelDownloadError } = recognizer;

    /** Stores the checks of the given verses of a live recitation. */
    const saveLiveResults = (recitation: LiveRecitation, verses: number[]) => {
        if (verses.length === 0) return;
        setAttempts(previous => ({
            ...previous,
            ...Object.fromEntries(verses.map(verse => [verse, { result: recitation.getResult(verse, true), transcript: '', hints: previous[verse]?.hints ?? 0 }])),
        }));
    };

    const live = useLiveRecitation({
        onUpdate: recitation => {
            const place = recitation.current;
            if (!place) return;
            saveLiveResults(recitation, recitation.reachedVerses.filter(verse => verse < place.verse));
            setLiveWords(recitation.getResult(place.verse, false).words);
            if (place.verse !== verseNumber) {
                setVerseNumber(place.verse);
                setRevealed(false);
                setHintCount(0);
            }
        },
        onEnd: recitation => {
            setLiveWords(null);
            if (!recitation) {
                setLiveHeardNothing(true);
                return;
            }
            const reached = recitation.reachedVerses;
            const last = reached[reached.length - 1];
            saveLiveResults(recitation, reached);
            setVerseNumber(last);
            if (!recitation.completed) return;
            if (sequential) {
                const next = queue.find(verse => verse > last);
                if (next) goToVerse(next);
                else finish();
            } else if (autoAdvanceEnabled && last < surahVerseCount && isFlawless(recitation.getResult(last, true))) {
                setAutoAdvance(true);
            }
        },
    });
    const liveListening = live.phase === 'listening';
    const recording = phase === 'recording' || liveListening;
    const recognizing = phase === 'recognizing' || live.phase === 'finishing' || live.phase === 'downloading';
    const screenBusy = busy || live.phase !== 'idle';

    const toggleLiveRecording = () => {
        if (liveListening) {
            void live.stop();
            return;
        }
        if (!live.downloaded) {
            void live.download();
            return;
        }
        // Up to where the session's verses run on without a gap ("retry mistakes" leaves gaps)
        let toVerse = verseNumber;
        while (sequential && queue.includes(toVerse + 1)) toVerse++;
        setAttempts(previous => Object.fromEntries(Object.entries(previous).filter(([verse]) => Number(verse) < verseNumber || Number(verse) > toVerse)));
        setLiveHeardNothing(false);
        setLiveWords([]);
        recognizer.reset();
        void live.start(selection.surahNumber, verseNumber, toVerse);
    };

    const audio = useGlobalAudio();
    const listening = (audio.audioState.isPlaying || audio.audioState.isLoading)
        && audio.audioState.currentVerse?.surahNumber === selection.surahNumber
        && audio.audioState.currentVerse?.number === verseNumber;

    const stopListening = () => {
        if (!listening) return;
        audio.cancelRepeat();
        void audio.stop();
    };

    /** Plays the current verse once in the selected reciter's voice, or stops it. */
    const toggleListen = () => {
        if (listening) stopListening();
        // A one-verse, one-play repeat session stops by itself after the verse
        else void audio.startRepeat(selection.surahNumber, { start: verseNumber, end: verseNumber, perVerse: 1, rangeCycles: 1, gapMs: 0 });
    };

    useEffect(() => {
        if (!isDataAvailable) return;
        let cancelled = false;
        void loadSurah(selection.surahNumber).then(surah => {
            if (cancelled || !surah) return;
            const verse = surah.verses[verseNumber - 1];
            setWords(verse ? getWordSegments(verse).map(segment => segment.arabic) : []);
        });
        return () => { cancelled = true; };
    }, [isDataAvailable, selection.surahNumber, verseNumber]);

    /** Moves to another verse; outside a session the previous verse's check is forgotten. */
    const goToVerse = (verse: number) => {
        stopListening();
        setVerseNumber(verse);
        setRevealed(false);
        setHintCount(0);
        setAutoAdvance(false);
        if (!sequential) setAttempts({});
        recognizer.reset();
    };

    const startSelection = (next: MemorizationSelection) => {
        setSelection(next);
        setQueue(next.scope === 'single' ? [] : versesOf(next));
        setAttempts({});
        setFinished(false);
        setVerseNumber(next.fromVerse);
        setRevealed(false);
        setHintCount(0);
        setAutoAdvance(false);
        recognizer.reset();
    };

    const finish = () => {
        setFinished(true);
        setAutoAdvance(false);
        recognizer.reset();
    };

    /** The next verse of the session after this one, or the summary after the last; the surah's next verse for a single verse. */
    const advance = () => {
        if (!sequential) {
            goToVerse(verseNumber + 1);
            return;
        }
        const next = queue.find(verse => verse > verseNumber);
        if (next) goToVerse(next);
        else finish();
    };

    useEffect(() => {
        if (!autoAdvance) return;
        const timer = setTimeout(advance, AUTO_ADVANCE_MS);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [autoAdvance]);

    const handleRetry = () => {
        setAttempts(({ [verseNumber]: _, ...rest }) => rest);
        setAutoAdvance(false);
        recognizer.reset();
    };

    const retryMistakes = () => {
        const remaining = versesOf(selection).filter(verse => !attempts[verse] || !isFlawless(attempts[verse].result));
        setAttempts(previous => Object.fromEntries(Object.entries(previous).filter(([verse]) => !remaining.includes(Number(verse)))));
        setQueue(remaining);
        setFinished(false);
        setVerseNumber(remaining[0]);
        setRevealed(false);
        setHintCount(0);
        recognizer.reset();
    };

    const toggleAutoAdvance = (enabled: boolean) => {
        setAutoAdvanceEnabled(enabled);
        if (!enabled) setAutoAdvance(false);
    };

    const toggleLiveMode = (enabled: boolean) => {
        if (screenBusy) return;
        setLiveMode(enabled);
        setLiveHeardNothing(false);
        recognizer.reset();
    };

    const header = (
        <AppHeader
            showReciter
            title={t('memorization.title')}
            showBackButton={true}
            onBackPress={() => navigation.goBack()}
            showHomeButton={true}
            onHomePress={() => navigation.navigate('Main')}
        />
    );

    if (!restored) return <SafeAreaView edges={['left', 'right']} style={common.container}>{header}</SafeAreaView>;

    if (!isDataAvailable) {
        return (
            <SafeAreaView edges={['left', 'right']} style={common.container}>
                {header}
                <DownloadRequired
                    title={t('memorization.downloadTitle')}
                    description={t('memorization.downloadDescription')}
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

    const currentSurah = surahs.find(s => s.number === selection.surahNumber);
    const surahTitle = currentSurah ? `${currentSurah.number}. ${getSurahName(t, currentSurah)}` : '';
    const verseCount = currentSurah?.verseCount ?? 0;
    // Prev/next stay inside the session's verses, or the surah for a single verse
    const [firstVerse, lastVerse] = sequential ? [selection.fromVerse, selection.toVerse] : [1, verseCount];
    const sessionVerses = versesOf(selection);
    const readCount = sessionVerses.filter(verse => attempts[verse]).length;
    const isLastInSession = !queue.some(verse => verse > verseNumber);

    const attempt = attempts[verseNumber];
    const result = attempt?.result;
    const count = (status: WordStatus) => result?.words.filter(w => w.status === status).length ?? 0;
    const legend: { status: WordStatus; color: string }[] = [
        { status: 'ok', color: theme.success },
        { status: 'wrong', color: theme.error },
        { status: 'missed', color: theme.error + '55' },
    ];

    // While followed live, a hidden verse opens up word by word; a hint or "show" opens the rest
    const shownLiveWords = liveWords?.filter((word, i) => revealed || i < hintCount || word.status !== 'unread') ?? [];

    const engineRows = getSpeechEngineRows(t, theme, support, activeModel, modelState);

    const liveHint = live.phase === 'downloading'
        ? t('verseFinder.modelDownload.progress', { percent: live.progress })
        : live.phase === 'listening'
            ? t('memorization.liveListening')
            : live.phase === 'finishing'
                ? t('memorization.checking')
                : live.downloaded ? t('memorization.liveTapToStart') : t('verseFinder.noModel', { size: LIVE_MODEL_MB });

    const micHint = liveMode ? liveHint : !activeModel
        ? recognizer.noModelHint
        : phase === 'recording'
            ? t('verseFinder.listening', { seconds: elapsed, max: MAX_RECORDING_SECONDS })
            : phase === 'recognizing'
                ? modelState.status === 'loading' ? t('verseFinder.loadingModel') : t('memorization.checking')
                : t('memorization.tapToStart');

    const micDisabled = recognizing || !(liveMode ? support?.microphone && support.worker : canRecord);

    const selectionCard = (
        <View style={common.sectionCard}>
            <TouchableOpacity
                style={[styles.selectionChip, screenBusy && common.disabled]}
                onPress={() => setPickerVisible(true)}
                disabled={screenBusy}
                activeOpacity={0.7}
                accessibilityLabel={t('memorization.change')}
            >
                <Text style={common.title}>{surahTitle}</Text>
                <ChevronDown size={20} color={theme.textSecondary} />
            </TouchableOpacity>
            {!finished && (
                <>
                    <View style={styles.navRow}>
                        {/* Mushaf direction, like the swipe: the next verse lies to the left */}
                        <AppButton
                            icon={<ChevronLeft size={20} color={theme.primary} />}
                            variant="outline"
                            shape="circle"
                            size="small"
                            onPress={() => goToVerse(verseNumber + 1)}
                            disabled={screenBusy || verseNumber >= lastVerse}
                            accessibilityLabel={t('memorization.nextVerse')}
                        />
                        <View style={styles.navCenter}>
                            <Text style={common.title}>{t('memorization.verseOf', { verse: verseNumber, count: verseCount })}</Text>
                            {sequential && (
                                <Text style={common.smallText}>{t('memorization.progress', { read: readCount, count: sessionVerses.length })}</Text>
                            )}
                        </View>
                        <AppButton
                            icon={<ChevronRight size={20} color={theme.primary} />}
                            variant="outline"
                            shape="circle"
                            size="small"
                            onPress={() => goToVerse(verseNumber - 1)}
                            disabled={screenBusy || verseNumber <= firstVerse}
                            accessibilityLabel={t('memorization.previousVerse')}
                        />
                    </View>
                    {sequential && <ProgressBar progress={(readCount / sessionVerses.length) * 100} height={6} />}
                    <View style={styles.autoRow}>
                        <ChevronsLeft size={20} color={theme.accent} />
                        <View style={common.flex1}>
                            <Text style={common.text}>{t('memorization.autoAdvanceSwitch')}</Text>
                            <Text style={common.smallText}>{t('memorization.autoAdvanceSwitchHint')}</Text>
                        </View>
                        <ModernSwitch value={autoAdvanceEnabled} onValueChange={toggleAutoAdvance} theme={theme} />
                    </View>
                    {isLiveRecitationSupported && (
                        <View style={styles.autoRow}>
                            <AudioLines size={20} color={theme.accent} />
                            <Text style={[common.text, common.flex1]}>{t('memorization.liveSwitch')}</Text>
                            <ModernSwitch value={liveMode} onValueChange={toggleLiveMode} theme={theme} accessibilityLabel={t('memorization.liveSwitch')} />
                        </View>
                    )}
                    {/* The model's licence wants this shown before first use, in Arabic too; afterwards it stays in About */}
                    {liveMode && !live.downloaded && (
                        <View style={styles.liveNotice}>
                            <Text style={common.text}>{t('memorization.liveNotice')}</Text>
                            <Text style={[common.text, styles.liveNoticeArabic]}>{t('memorization.liveNoticeArabic')}</Text>
                        </View>
                    )}
                </>
            )}
        </View>
    );

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            {header}
            <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
                {support && !support.secureContext && (
                    <View style={[common.sectionCard, styles.warningCard]}>
                        <TriangleAlert size={20} color={theme.warning} />
                        <Text style={[common.text, common.flex1]}>{t('verseFinder.insecureWarning')}</Text>
                    </View>
                )}

                {selectionCard}

                {finished ? (
                    <MemorizationSummary
                        title={surahTitle}
                        verses={sessionVerses}
                        attempts={attempts}
                        onOpenVerse={verse => {
                            setFinished(false);
                            goToVerse(verse);
                        }}
                        onRetryMistakes={retryMistakes}
                        onRestart={() => startSelection(selection)}
                        onNewSelection={() => setPickerVisible(true)}
                    />
                ) : (
                    <>
                        <VerseSwipeStage
                            style={common.sectionCard}
                            pageKey={verseNumber}
                            canNext={verseNumber < lastVerse}
                            canPrevious={verseNumber > firstVerse}
                            onNext={() => goToVerse(verseNumber + 1)}
                            onPrevious={() => goToVerse(verseNumber - 1)}
                            disabled={screenBusy}
                            countdownMs={autoAdvance ? AUTO_ADVANCE_MS : null}
                        >
                            <View style={styles.verseActions}>
                                <AppButton
                                    title={t(listening ? 'memorization.stopListening' : 'memorization.listen')}
                                    icon={listening ? <Square size={14} color={theme.primary} fill={theme.primary} /> : <Volume2 size={16} color={theme.primary} />}
                                    variant="ghost"
                                    size="small"
                                    onPress={toggleListen}
                                    disabled={recording}
                                />
                                {!result && (
                                    <View style={common.row}>
                                        <AppButton
                                            title={t('memorization.hint')}
                                            icon={<Lightbulb size={16} color={theme.primary} />}
                                            variant="ghost"
                                            size="small"
                                            onPress={() => setHintCount(shown => shown + 1)}
                                            disabled={revealed || hintCount >= words.length}
                                        />
                                        <AppButton
                                            title={t(revealed ? 'memorization.hideVerse' : 'memorization.showVerse')}
                                            icon={revealed ? <EyeOff size={16} color={theme.primary} /> : <Eye size={16} color={theme.primary} />}
                                            variant="ghost"
                                            size="small"
                                            onPress={() => setRevealed(shown => !shown)}
                                        />
                                    </View>
                                )}
                            </View>
                            {liveListening && shownLiveWords.length > 0 ? (
                                <RecitedVerse result={{ words: shownLiveWords }} />
                            ) : result ? (
                                <>
                                    <RecitedVerse result={result} />
                                    <View style={styles.legendRow}>
                                        {legend.map(({ status, color }) => (
                                            <View key={status} style={styles.legendItem}>
                                                <View style={[styles.legendSwatch, { backgroundColor: color }]} />
                                                <Text style={common.smallText}>{t(`memorization.legend.${status}`, { count: count(status) })}</Text>
                                            </View>
                                        ))}
                                        {result.words.some(w => w.parts?.some(p => p.error)) && (
                                            <View style={styles.legendItem}>
                                                <View style={[styles.legendSwatch, { backgroundColor: LETTER_WRONG_COLOR }]} />
                                                <Text style={common.smallText}>{t('memorization.legend.letter')}</Text>
                                            </View>
                                        )}
                                    </View>
                                </>
                            ) : revealed ? (
                                <ArabicText style={styles.verseArabic}>{words.join(' ')}</ArabicText>
                            ) : hintCount > 0 ? (
                                <ArabicText style={styles.verseArabic}>
                                    {words.slice(0, hintCount).join(' ')}{hintCount < words.length ? ' …' : ''}
                                </ArabicText>
                            ) : (
                                <Text style={styles.hiddenVerse}>{t('memorization.hiddenVerse')}</Text>
                            )}
                        </VerseSwipeStage>

                        {result && attempt && (
                            <View style={common.sectionCard}>
                                <Text style={common.title}>{t('memorization.accuracy', { percent: Math.round(result.accuracy * 100) })}</Text>
                                <Text style={[common.text, common.mtSm]}>
                                    {count('wrong') + count('missed') === 0
                                        ? t('memorization.allCorrect')
                                        : t('memorization.summary', { wrong: count('wrong'), missed: count('missed') })}
                                </Text>
                                {autoAdvance && (
                                    <View style={[styles.autoNotice, common.mtSm]}>
                                        <Text style={[common.textAccent, common.flex1]}>
                                            {t(sequential && isLastInSession ? 'memorization.autoFinish' : 'memorization.autoAdvance')}
                                        </Text>
                                        <AppButton
                                            title={t('memorization.stay')}
                                            variant="ghost"
                                            size="small"
                                            onPress={() => setAutoAdvance(false)}
                                        />
                                    </View>
                                )}
                                {!!attempt.transcript && (
                                    <>
                                        <Text style={[common.sectionLabel, common.mtMd, common.mbXs]}>{t('verseFinder.heard')}</Text>
                                        <ArabicText style={styles.transcript}>{attempt.transcript}</ArabicText>
                                    </>
                                )}
                            </View>
                        )}

                        {(liveMode ? liveHeardNothing : phase === 'done' && !error) && !result && !recording && (
                            <Text style={[common.note, common.textCenter]}>{t('memorization.nothingHeard')}</Text>
                        )}
                        {live.error && <Text style={[common.note, common.textCenter]}>{live.error}</Text>}
                        {error && <Text style={[common.note, common.textCenter]}>{error}</Text>}
                        <TouchableOpacity
                            style={[micStyles.infoButton, detailsVisible && micStyles.infoButtonActive]}
                            onPress={() => setDetailsVisible(v => !v)}
                            accessibilityRole="button"
                            accessibilityLabel={t('verseFinder.details')}
                        >
                            <Info size={18} color={detailsVisible ? theme.primary : theme.textSecondary} />
                        </TouchableOpacity>

                        {detailsVisible && (
                            <View style={common.sectionCard}>
                                <SpeechStatusRows rows={engineRows} />
                                {modelState.status === 'error' && <Text style={[common.smallText, common.mtSm]}>{modelState.message}</Text>}
                                <View style={[styles.buttonRow, common.mtMd]}>
                                    <AppButton
                                        title={t('verseFinder.manageModels')}
                                        icon={<Boxes size={16} color={theme.primary} />}
                                        variant="outline"
                                        size="small"
                                        onPress={() => setManagerVisible(true)}
                                        disabled={screenBusy}
                                    />
                                </View>
                            </View>
                        )}

                        <View style={micStyles.micArea}>
                            <TouchableOpacity
                                style={[micStyles.micButton, recording && micStyles.micButtonRecording, micDisabled && common.disabled]}
                                onPress={() => {
                                    setAutoAdvance(false);
                                    // The microphone would hear the reciter
                                    stopListening();
                                    if (liveMode) toggleLiveRecording();
                                    else void recognizer.toggleRecording();
                                }}
                                disabled={micDisabled}
                                activeOpacity={0.85}
                                accessibilityLabel={recording ? t('verseFinder.stop') : t('verseFinder.start')}
                            >
                                {recording
                                    ? <Square size={40} color={theme.headerText} fill={theme.headerText} />
                                    : <Mic size={48} color={theme.headerText} />}
                            </TouchableOpacity>
                            <Text style={micStyles.micHint}>{support && !support.microphone ? t('verseFinder.errors.unsupported') : micHint}</Text>
                            {phase === 'recording' && (
                                <ProgressBar progress={(elapsed / MAX_RECORDING_SECONDS) * 100} style={micStyles.recordingProgress} />
                            )}
                            {live.phase === 'downloading' && <ProgressBar progress={live.progress} style={micStyles.recordingProgress} />}
                            {modelProgress !== null && <ProgressBar progress={modelProgress} style={micStyles.recordingProgress} />}
                            {modelDownloadError && <Text style={[common.smallText, common.textCenter]}>{t('verseFinder.modelDownload.error', { message: modelDownloadError })}</Text>}
                            <View style={styles.buttonRow}>
                                {lastAudio && (
                                    <AppButton
                                        title={playing ? t('verseFinder.playing') : t('verseFinder.playRecording')}
                                        icon={<Play size={16} color={theme.primary} />}
                                        variant="outline"
                                        size="small"
                                        onPress={recognizer.play}
                                        disabled={playing || recording}
                                    />
                                )}
                                {(phase === 'done' || result) && (
                                    <AppButton
                                        title={t('memorization.retry')}
                                        icon={<RotateCcw size={16} color={theme.primary} />}
                                        variant="outline"
                                        size="small"
                                        onPress={handleRetry}
                                        disabled={screenBusy}
                                    />
                                )}
                                {result && !autoAdvance && (sequential || verseNumber < verseCount) && (
                                    <AppButton
                                        title={t(sequential && isLastInSession ? 'memorization.showSummary' : 'memorization.nextVerse')}
                                        icon={<ChevronLeft size={16} color={theme.headerText} />}
                                        size="small"
                                        onPress={sequential ? advance : () => goToVerse(verseNumber + 1)}
                                        disabled={screenBusy}
                                    />
                                )}
                                {sequential && !(result && isLastInSession) && (
                                    <AppButton
                                        title={t('memorization.finish')}
                                        icon={<Flag size={16} color={theme.primary} />}
                                        variant="ghost"
                                        size="small"
                                        onPress={finish}
                                        disabled={screenBusy}
                                    />
                                )}
                            </View>
                        </View>
                    </>
                )}
            </ScrollView>

            <SurahVersePickerModal
                visible={pickerVisible}
                selection={selection}
                onSelect={startSelection}
                onClose={() => setPickerVisible(false)}
            />
            <VerseModelManager
                visible={managerVisible}
                onClose={() => setManagerVisible(false)}
                support={support}
                selectedId={recognizer.selectedId}
                downloaded={recognizer.downloaded}
                onSelect={recognizer.selectModel}
                onChanged={recognizer.refreshDownloaded}
            />
        </SafeAreaView>
    );
};
