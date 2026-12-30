import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { loadSurah } from '@/data/quranData';
import { isLiveModelDownloaded, loadLiveEngine, LiveSession, loadSurahSounds, startLiveSession } from '@/services/liveRecitationEngine';
import { getWordSegments } from '@/utils/arabicText';
import { LiveRecitation } from '@/utils/liveRecitation';
import type { HeardSound } from '@/utils/phonemeAligner';
import type { VerseModel } from '@/services/verseModels';

/** Time after the passage's last word before listening stops by itself, so the word can be finished. */
const END_DELAY_MS = 2000;

export type LivePhase = 'idle' | 'downloading' | 'listening' | 'finishing';

interface LiveRecitationHandlers {
    /** Something was heard: read the words' states from `recitation`. */
    onUpdate: (recitation: LiveRecitation) => void;
    /** Listening ended and every word is judged; null if nothing was heard. */
    onEnd: (recitation: LiveRecitation | null) => void;
}

/**
 * Follows a recitation of several verses live (web only), with `model` when the picked speech model hears sounds,
 * otherwise with the live following's own one.
 */
export const useLiveRecitation = (handlers: LiveRecitationHandlers, model: VerseModel | null) => {
    const { t } = useTranslation();
    const [phase, setPhase] = useState<LivePhase>('idle');
    const [downloaded, setDownloaded] = useState(false);
    const [progress, setProgress] = useState(0);
    const [error, setError] = useState<string | null>(null);
    const handlersRef = useRef(handlers);
    handlersRef.current = handlers;
    const sessionRef = useRef<LiveSession | null>(null);
    const recitationRef = useRef<LiveRecitation | null>(null);
    /** Sounds that came before the reference was loaded. */
    const heardRef = useRef<HeardSound[]>([]);
    const endTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const startingRef = useRef(false);
    const unmountedRef = useRef(false);

    const clearEndTimer = () => {
        if (endTimerRef.current) clearTimeout(endTimerRef.current);
        endTimerRef.current = null;
    };

    useEffect(() => {
        unmountedRef.current = false;
        void isLiveModelDownloaded().then(setDownloaded);
        return () => {
            unmountedRef.current = true;
            clearEndTimer();
            sessionRef.current?.cancel();
            sessionRef.current = null;
        };
    }, []);

    const download = useCallback(async () => {
        setError(null);
        setProgress(0);
        setPhase('downloading');
        try {
            await loadLiveEngine(fraction => setProgress(Math.round(fraction * 100)));
            setDownloaded(true);
        } catch (e: any) {
            setError(t('verseFinder.modelDownload.error', { message: String(e?.message ?? e) }));
        } finally {
            setPhase('idle');
        }
    }, [t]);

    const stop = useCallback(async () => {
        const session = sessionRef.current;
        if (!session) return;
        sessionRef.current = null;
        clearEndTimer();
        setPhase('finishing');
        await session.stop();
        if (unmountedRef.current) return;
        const recitation = recitationRef.current;
        setPhase('idle');
        handlersRef.current.onEnd(recitation?.reachedVerses.length ? recitation : null);
    }, []);

    const start = useCallback(async (surah: number, fromVerse: number, toVerse: number) => {
        if (startingRef.current || sessionRef.current) return;
        startingRef.current = true;
        const fail = (failed: LiveSession | null, e: Error) => {
            failed?.cancel();
            sessionRef.current = null;
            clearEndTimer();
            setPhase('idle');
            setError(t('verseFinder.errors.recognition', { message: e.message }));
        };
        setError(null);
        recitationRef.current = null;
        heardRef.current = [];
        // Loaded while the microphone opens: Safari only lets the tap itself start audio
        const reference = Promise.all([loadSurahSounds(surah), loadSurah(surah)]);
        reference.catch(() => { });
        let session: LiveSession;
        try {
            session = await startLiveSession({
                onSounds: sounds => {
                    heardRef.current.push(...sounds);
                    const recitation = recitationRef.current;
                    if (!recitation) return;
                    recitation.push(heardRef.current.splice(0));
                    if (!sessionRef.current) return;
                    handlersRef.current.onUpdate(recitation);
                    if (recitation.completed && !endTimerRef.current) endTimerRef.current = setTimeout(stop, END_DELAY_MS);
                },
                onError: e => fail(sessionRef.current, e),
            }, model);
        } catch {
            if (!unmountedRef.current) setError(t('verseFinder.errors.microphone'));
            return;
        } finally {
            startingRef.current = false;
        }
        if (unmountedRef.current) {
            session.cancel();
            return;
        }
        sessionRef.current = session;
        setPhase('listening');
        try {
            const [sounds, data] = await reference;
            if (sessionRef.current !== session) return;
            const displayed: Record<number, string[]> = {};
            for (let verse = fromVerse; verse <= toVerse; verse++) {
                const text = data?.verses[verse - 1];
                displayed[verse] = text ? getWordSegments(text).map(segment => segment.arabic) : [];
            }
            recitationRef.current = new LiveRecitation(fromVerse, toVerse, sounds, displayed);
        } catch (e: any) {
            fail(session, e);
        }
    }, [model, stop, t]);

    return { phase, downloaded: !!model || downloaded, progress, error, download, start, stop };
};
