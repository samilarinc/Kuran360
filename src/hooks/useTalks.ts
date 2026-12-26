import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import {
    EMPTY_TALKS,
    TalksState,
    loadLocalTalks,
    loadRemoteTalks,
    saveLocalTalks,
    saveRemoteTalks,
} from '@/services/talks';

// Watching saves the position every few seconds; the account gets it at most this often
const REMOTE_DELAY_MS = 5000;

/**
 * The talks state, shared by the Talks screens through the device storage and the account:
 * loads the newer of the two, saves every change to the device at once and to the account shortly after.
 */
export const useTalks = () => {
    const { user } = useAuth();
    const uid = user?.uid ?? null;
    const [state, setState] = useState<TalksState | null>(null);
    const latest = useRef<TalksState>(EMPTY_TALKS);
    const pending = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        let cancelled = false;
        void (async () => {
            const local = await loadLocalTalks();
            let chosen = local;
            if (uid) {
                try {
                    const remote = await loadRemoteTalks(uid);
                    if (remote && remote.updatedAt > local.updatedAt) {
                        chosen = remote;
                        void saveLocalTalks(remote);
                    } else if (local.updatedAt > (remote?.updatedAt ?? 0)) {
                        saveRemoteTalks(uid, local).catch(() => { });
                    }
                } catch { }
            }
            if (!cancelled) {
                latest.current = chosen;
                setState(chosen);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [uid]);

    const flush = useCallback(() => {
        if (pending.current) clearTimeout(pending.current);
        pending.current = null;
        if (uid) saveRemoteTalks(uid, latest.current).catch(() => { });
    }, [uid]);

    // Leaving the screen sends what is still waiting
    useEffect(() => () => {
        if (pending.current) flush();
    }, [flush]);

    /** Applies a change; `immediate` sends it to the account now (adding or removing a series, a note) */
    const update = useCallback((change: (current: TalksState) => TalksState, immediate = false) => {
        const next = { ...change(latest.current), updatedAt: Date.now() };
        latest.current = next;
        setState(next);
        void saveLocalTalks(next);
        if (!uid) return;
        if (immediate) return flush();
        if (!pending.current) pending.current = setTimeout(flush, REMOTE_DELAY_MS);
    }, [uid, flush]);

    return { state, update };
};
