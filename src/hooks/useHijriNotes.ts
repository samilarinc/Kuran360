import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { HijriNoteEntry } from '@/utils/hijriCalendar';

const NOTES_KEY = 'hijri-cal-notes';

export type NotesByDay = Record<string, HijriNoteEntry[]>;

export const hijriNoteKey = (y: number, m: number, d: number) => `${y}-${m}-${d}`;

/** Parses stored notes; early versions kept a single string per day instead of a list */
const parseNotes = (raw: string | null): NotesByDay => {
    if (!raw) return {};
    try {
        const parsed = JSON.parse(raw) || {};
        const notes: NotesByDay = {};
        for (const [key, value] of Object.entries(parsed)) {
            if (typeof value === 'string') notes[key] = [{ id: `${key}-0`, text: value, ts: 0 }];
            else if (Array.isArray(value)) notes[key] = value as HijriNoteEntry[];
        }
        return notes;
    } catch {
        return {};
    }
};

/** Stored notes plus any added before the store was read; a note in both is kept once */
const mergeNotes = (stored: NotesByDay, added: NotesByDay): NotesByDay => {
    const merged: NotesByDay = { ...stored };
    for (const [key, list] of Object.entries(added)) {
        const seen = new Set((merged[key] || []).map(n => n.id));
        merged[key] = [...(merged[key] || []), ...list.filter(n => !seen.has(n.id))];
    }
    return merged;
};

const newNoteId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

/** Per-day notes of the Hijri calendar, kept on the device */
export const useHijriNotes = () => {
    const [notes, setNotes] = useState<NotesByDay>({});
    // Nothing is written before the store is read, so an early write can't wipe the saved notes
    const loaded = useRef(false);

    useEffect(() => {
        // If the store can't be read, nothing is written either, so the saved notes stay intact
        AsyncStorage.getItem(NOTES_KEY).then(raw => {
            loaded.current = true;
            setNotes(prev => mergeNotes(parseNotes(raw), prev));
        }).catch(() => { });
    }, []);

    useEffect(() => {
        if (loaded.current) AsyncStorage.setItem(NOTES_KEY, JSON.stringify(notes)).catch(() => { });
    }, [notes]);

    const update = useCallback((change: (prev: NotesByDay) => NotesByDay) => setNotes(change), []);

    const addNote = useCallback((key: string, text: string) => {
        const trimmed = text.trim();
        if (!trimmed) return;
        const entry: HijriNoteEntry = { id: newNoteId(), text: trimmed, ts: Date.now() };
        update(prev => ({ ...prev, [key]: [...(prev[key] || []), entry] }));
    }, [update]);

    const deleteNote = useCallback((key: string, id: string) => {
        update(prev => {
            const remaining = (prev[key] || []).filter(n => n.id !== id);
            const next = { ...prev };
            if (remaining.length) next[key] = remaining; else delete next[key];
            return next;
        });
    }, [update]);

    return { notes, addNote, deleteNote };
};
