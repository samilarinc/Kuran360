import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MAX_RECORDING_SECONDS, playRecording, Recording, speechModel, startRecording, Transcript } from '@/services/verseFinder';
import { DEFAULT_MODEL_ID, getVerseModel } from '@/services/verseModels';
import { useSpeechModel } from '@/hooks/useSpeechModel';

export type RecognizerPhase = 'idle' | 'recording' | 'recognizing' | 'done';

/**
 * Microphone + speech model plumbing for screens that turn a recitation into text
 * (device checks, the selected model, recording, playback). `onTranscript` gets what
 * was heard once recognition finishes; what to do with it is up to the screen.
 * `textOnly` keeps to the models that write Arabic text.
 */
export const useSpeechRecognizer = (onTranscript: (transcript: Transcript) => void | Promise<void>, textOnly = false) => {
    const { t } = useTranslation();
    const {
        support, downloaded, selectedId, activeModel, activeModelRef, modelState, modelProgress, modelDownloadError,
        refreshDownloaded, downloadDefaultModel, loadModel, selectModel,
    } = useSpeechModel(textOnly);
    const [phase, setPhase] = useState<RecognizerPhase>('idle');
    const [elapsed, setElapsed] = useState(0);
    const [error, setError] = useState<string | null>(null);
    const [lastAudio, setLastAudio] = useState<Float32Array | null>(null);
    const [playing, setPlaying] = useState(false);
    const recordingRef = useRef<Recording | null>(null);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const startingRef = useRef(false);
    const unmountedRef = useRef(false);
    const onTranscriptRef = useRef(onTranscript);
    onTranscriptRef.current = onTranscript;

    useEffect(() => {
        unmountedRef.current = false;
        return () => {
            unmountedRef.current = true;
            if (timerRef.current) clearInterval(timerRef.current);
            recordingRef.current?.cancel();
        };
    }, []);

    const recognize = useCallback(async (recording: Recording) => {
        setPhase('recognizing');
        try {
            const audio = await recording.stop();
            setLastAudio(audio);
            await loadModel();
            const transcript = await speechModel.transcribe(audio);
            await onTranscriptRef.current({ ...transcript, text: transcript.text.trim() });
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
        if (recording) void recognize(recording);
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
    }, [phase, stopRecording, loadModel, downloadDefaultModel, activeModelRef, t]);

    const play = useCallback(async () => {
        if (!lastAudio || playing) return;
        setPlaying(true);
        try {
            await playRecording(lastAudio);
        } finally {
            setPlaying(false);
        }
    }, [lastAudio, playing]);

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
        modelDownloadError,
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
