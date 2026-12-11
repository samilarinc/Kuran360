import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    checkDeviceSupport,
    DeviceSupport,
    isModelSupported,
    MAX_RECORDING_SECONDS,
    playRecording,
    Recording,
    speechModel,
    startRecording,
} from '@/services/verseFinder';
import {
    DEFAULT_MODEL_ID,
    downloadModel,
    getDownloadedModels,
    getSelectedModelId,
    getVerseModel,
    setSelectedModelId,
    VERSE_MODELS,
    VerseModelId,
} from '@/services/verseModels';
import { DOWNLOAD_KEYS, useDownload, useDownloadFinished } from '@/services/downloads';

export type ModelState =
    | { status: 'idle' }
    | { status: 'loading' }
    | { status: 'ready' }
    | { status: 'error'; message: string };

export type RecognizerPhase = 'idle' | 'recording' | 'recognizing' | 'done';

/**
 * Microphone + speech model plumbing for screens that turn a recitation into text
 * (device checks, the selected model, recording, playback). `onTranscript` gets the text
 * once recognition finishes; what to do with it is up to the screen.
 */
export const useSpeechRecognizer = (onTranscript: (text: string) => void | Promise<void>) => {
    const { t } = useTranslation();
    const [support, setSupport] = useState<DeviceSupport | null>(null);
    const [downloaded, setDownloaded] = useState<Set<VerseModelId>>(new Set());
    const [selectedId, setSelectedId] = useState<VerseModelId | null>(null);
    const [modelState, setModelState] = useState<ModelState>(() =>
        speechModel.ready ? { status: 'ready' } : { status: 'idle' },
    );
    const [phase, setPhase] = useState<RecognizerPhase>('idle');
    const [elapsed, setElapsed] = useState(0);
    const [error, setError] = useState<string | null>(null);
    const [lastAudio, setLastAudio] = useState<Float32Array | null>(null);
    const [playing, setPlaying] = useState(false);
    // The default model, downloaded by the mic when nothing is on the device yet
    const defaultModelDownload = useDownload(DOWNLOAD_KEYS.model(DEFAULT_MODEL_ID));
    const modelProgress = defaultModelDownload.progressOrNull;
    const recordingRef = useRef<Recording | null>(null);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const startingRef = useRef(false);
    const unmountedRef = useRef(false);
    const onTranscriptRef = useRef(onTranscript);
    onTranscriptRef.current = onTranscript;

    // The model the mic uses: the selected one, if it's downloaded and runs on this device
    const activeModel = selectedId && downloaded.has(selectedId) && (!support || isModelSupported(getVerseModel(selectedId), support))
        ? getVerseModel(selectedId)
        : null;
    const activeModelRef = useRef(activeModel);
    activeModelRef.current = activeModel;

    const refreshDownloaded = useCallback(async () => {
        setDownloaded(await getDownloadedModels());
    }, []);

    useEffect(() => {
        unmountedRef.current = false;
        (async () => {
            const [deviceSupport, saved, available] = await Promise.all([
                checkDeviceSupport(),
                getSelectedModelId(),
                getDownloadedModels(),
            ]);
            setSupport(deviceSupport);
            setDownloaded(available);
            // The saved model if it's still usable, otherwise the default
            const usable = VERSE_MODELS.filter(m => available.has(m.id) && isModelSupported(m, deviceSupport));
            setSelectedId(saved && usable.some(m => m.id === saved) ? saved : DEFAULT_MODEL_ID);
        })();
        return () => {
            unmountedRef.current = true;
            if (timerRef.current) clearInterval(timerRef.current);
            recordingRef.current?.cancel();
        };
    }, []);

    // A download finished, here or on another screen: pick up the new model
    useDownloadFinished(refreshDownloaded);

    // Reflect a model that's no longer loaded (switched or deleted in the manager)
    useEffect(() => {
        if (speechModel.modelId !== activeModel?.id) setModelState({ status: 'idle' });
    }, [activeModel?.id, downloaded]);

    const { start: startDefaultDownload } = defaultModelDownload;
    const downloadDefaultModel = useCallback(() => {
        startDefaultDownload((onProgress, signal) =>
            downloadModel(getVerseModel(DEFAULT_MODEL_ID), fraction => onProgress({ progress: Math.round(fraction * 100) }), signal),
        );
    }, [startDefaultDownload]);

    const loadModel = useCallback(async () => {
        const model = activeModelRef.current;
        if (!model) throw new Error(t('verseFinder.noModel'));
        if (!(speechModel.ready && speechModel.modelId === model.id)) setModelState({ status: 'loading' });
        try {
            await speechModel.load(model);
            setModelState({ status: 'ready' });
        } catch (e: any) {
            setModelState({ status: 'error', message: String(e?.message ?? e) });
            throw e;
        }
    }, [t]);

    const recognize = useCallback(async (recording: Recording) => {
        setPhase('recognizing');
        try {
            const audio = await recording.stop();
            setLastAudio(audio);
            await loadModel();
            const { text } = await speechModel.transcribe(audio);
            await onTranscriptRef.current(text.trim());
        } catch (e: any) {
            setError(t('verseFinder.errors.recognition', { message: String(e?.message ?? e) }));
        } finally {
            setPhase('done');
        }
    }, [loadModel, t]);

    const stopRecording = useCallback(() => {
        if (timerRef.current) clearInterval(timerRef.current);
        timerRef.current = null;
        const recording = recordingRef.current;
        recordingRef.current = null;
        if (recording) recognize(recording);
    }, [recognize]);

    /** Starts recording, or stops it and recognizes what was said. */
    const toggleRecording = useCallback(async () => {
        if (phase === 'recording') {
            stopRecording();
            return;
        }
        if (phase === 'recognizing' || startingRef.current) return;
        // Without a model the mic downloads the default one first
        if (!activeModelRef.current) {
            downloadDefaultModel();
            return;
        }
        setError(null);
        startingRef.current = true;
        let recording: Recording;
        try {
            recording = await startRecording();
        } catch {
            startingRef.current = false;
            if (!unmountedRef.current) setError(t('verseFinder.errors.microphone'));
            return;
        }
        startingRef.current = false;
        // The screen was left while the mic was starting: don't keep it live
        if (unmountedRef.current) {
            recording.cancel();
            return;
        }
        recordingRef.current = recording;
        if (timerRef.current) clearInterval(timerRef.current);
        // Start the model while the user is reciting, so it's ready when they stop
        loadModel().catch(() => { /* shown by the screen through modelState */ });
        setPhase('recording');
        setElapsed(0);
        const startedAt = Date.now();
        timerRef.current = setInterval(() => {
            const seconds = Math.floor((Date.now() - startedAt) / 1000);
            setElapsed(seconds);
            if (seconds >= MAX_RECORDING_SECONDS) stopRecording();
        }, 250);
    }, [phase, stopRecording, loadModel, downloadDefaultModel, t]);

    const play = useCallback(async () => {
        if (!lastAudio || playing) return;
        setPlaying(true);
        try {
            await playRecording(lastAudio);
        } finally {
            setPlaying(false);
        }
    }, [lastAudio, playing]);

    const selectModel = useCallback((id: VerseModelId) => {
        setSelectedId(id);
        setSelectedModelId(id);
    }, []);

    /** Back to the start: forgets the last recording and error. */
    const reset = useCallback(() => {
        setPhase('idle');
        setError(null);
        setLastAudio(null);
    }, []);

    return {
        support,
        downloaded,
        selectedId,
        activeModel,
        modelState,
        phase,
        elapsed,
        error,
        lastAudio,
        playing,
        // Without a model the mic downloads it first
        canRecord: !!support?.microphone && support.worker && modelProgress === null,
        /** 0–100 while the default model downloads, otherwise null */
        modelProgress,
        modelDownloadError: defaultModelDownload.error,
        /** Mic hint while there's no model: the download's progress, or what tapping the mic will download */
        noModelHint: modelProgress !== null
            ? t('verseFinder.modelDownload.progress', { percent: modelProgress })
            : t('verseFinder.noModel', { size: getVerseModel(DEFAULT_MODEL_ID).sizeMb }),
        busy: phase === 'recording' || phase === 'recognizing' || modelState.status === 'loading',
        toggleRecording,
        play,
        selectModel,
        refreshDownloaded,
        reset,
    };
};
