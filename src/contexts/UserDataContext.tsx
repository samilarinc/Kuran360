import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { doc, setDoc } from '@/services/firestore';
import { db } from '@/services/firebase';
import { useStableMethods } from '@/hooks/useStableMethods';
import { useAuth } from './AuthContext';
import { Bookmark, LastRead, QuranPagePosition, UserData, DuaItem, DuaRequest } from '@/types';
import { collection, limit, onSnapshot, orderBy, query, deleteDoc } from '@/services/firestore';
import {
    bookmarkKey, cleanNote, createBookmark, mergeBookmarks, VerseInfo,
} from '@/utils/bookmarks';
import {
    addBookmarkChanges, applyUserDataOps, bookmarkStamp, duaFromRequest, UserDataChange, UserDataLists, UserDataOp,
} from '@/utils/userDataOps';
import {
    loadPendingOps, loadUserDataCopy, queueUserDataChanges, saveUserDataCopy, sendPendingOps,
} from '@/services/userDataPending';
import { inChunks } from '@/utils/inChunks';
import { readStored } from '@/utils/readStored';
import { startFastingKazaSync } from '@/services/fastingKazaSync';
import { onSignOutFlush } from '@/services/deviceAccount';
import { startPersonalHatimSync } from '@/services/personalHatimSync';
import { startMyVersesSync } from '@/services/myVersesSync';

type UserDataContextType = {
    bookmarks: Bookmark[];
    lastRead: LastRead[];
    duaList: DuaItem[];
    duaRequests: DuaRequest[];
    addBookmark: (surahNumber: number, verseNumber: number, surahName: string, verseText: string, note?: string) => Promise<void>;
    removeBookmark: (bookmarkId: string) => Promise<void>;
    /** Puts a just removed bookmark back as it was (undo) */
    restoreBookmark: (bookmark: Bookmark) => Promise<void>;
    /**
     * Sets a verse's note; an empty note removes the note and keeps the bookmark.
     * A verse without a bookmark is bookmarked, with the surah name and text from `verse`.
     */
    updateBookmarkNote: (surahNumber: number, verseNumber: number, note: string, verse?: Pick<VerseInfo, 'surahName' | 'verseText'>) => Promise<void>;
    getBookmark: (surahNumber: number, verseNumber: number) => Bookmark | undefined;
    isBookmarked: (surahNumber: number, verseNumber: number) => boolean;
    /** The mushaf page the reader was last on, synced with the account; null until known */
    quranPage: number | null;
    /** True once the saved page is known (device copy loaded, and the account's when signed in) */
    quranPageReady: boolean;
    saveQuranPage: (page: number) => void;
    addToLastRead: (surahNumber: number, verseNumber: number, surahName: string, verseText: string) => Promise<void>;
    // Dua methods
    addDua: (person: string, topic: string, isPersonal: boolean) => Promise<void>;
    updateDua: (duaId: string, updates: Partial<DuaItem>) => Promise<void>;
    deleteDua: (duaId: string) => Promise<void>;
    /** Unchecks every dua, to say them all again */
    restartDuas: () => Promise<void>;
    acceptDuaRequest: (request: DuaRequest) => Promise<void>;
    rejectDuaRequest: (requestId: string) => Promise<void>;
    /** Rejects every request loaded */
    rejectAllDuaRequests: () => Promise<void>;
    loading: boolean;
};

const UserDataContext = createContext<UserDataContextType | undefined>(undefined);

type VerseBookmarksContextType = Pick<UserDataContextType, 'getBookmark' | 'addBookmark' | 'removeBookmark' | 'updateBookmarkNote'>;
const VerseBookmarksContext = createContext<VerseBookmarksContextType | undefined>(undefined);

const EMPTY_USER_DATA: UserData = { bookmarks: [], lastRead: [], duaList: [] };

const LAST_READ_STORAGE_KEY = 'quran_app_last_read';
const BOOKMARKS_STORAGE_KEY = 'quran_app_bookmarks';
const QURAN_PAGE_STORAGE_KEY = 'quranPageLastPage';
const MAX_LAST_READ = 5;
// Anyone with the link can send requests, so only the newest are loaded
const MAX_DUA_REQUESTS = 100;

/** The list's entries that are usable: the account's document can hold anything, and a broken entry would crash the app */
const cleanList = <T extends object>(value: unknown, valid: (item: T) => boolean): T[] =>
    (Array.isArray(value) ? value : []).filter((item): item is T => !!item && typeof item === 'object' && valid(item as T));

const isVerse = (item: { surahNumber: number; verseNumber: number; surahName: string }) =>
    Number.isFinite(item.surahNumber) && Number.isFinite(item.verseNumber) && typeof item.surahName === 'string';
const optionalText = (value: unknown) => value == null || typeof value === 'string';

const cleanUserData = (data: Partial<UserData>): UserData & UserDataLists => ({
    bookmarks: cleanList<Bookmark>(data.bookmarks, item => isVerse(item) && optionalText(item.verseText) && optionalText(item.note)),
    lastRead: cleanList<LastRead>(data.lastRead, item => isVerse(item) && optionalText(item.verseText)),
    ...(Number.isFinite(data.quranPage?.page) && Number.isFinite(data.quranPage?.timestamp) && { quranPage: data.quranPage }),
    duaList: cleanList<DuaItem>(data.duaList, item => typeof item.id === 'string' && optionalText(item.person) && optionalText(item.topic)),
});

// Union of the lists: each verse keeps its newest timestamp, newest verses first, capped
const mergeLastRead = (...lists: LastRead[][]): LastRead[] => {
    const newest = new Map<string, LastRead>();
    for (const item of lists.flat()) {
        const key = `${item.surahNumber}:${item.verseNumber}`;
        const existing = newest.get(key);
        if (!existing || (item.timestamp ?? 0) > (existing.timestamp ?? 0)) newest.set(key, item);
    }
    return [...newest.values()].sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0)).slice(0, MAX_LAST_READ);
};

const sameLastRead = (a: LastRead[], b: LastRead[]): boolean =>
    a.length === b.length && a.every((item, i) =>
        item.surahNumber === b[i].surahNumber && item.verseNumber === b[i].verseNumber && item.timestamp === b[i].timestamp);

export const UserDataProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const { user } = useAuth();
    const queryClient = useQueryClient();
    const userDataKey = ['userData', user?.uid ?? null];
    const duaRequestsKey = ['duaRequests', user?.uid ?? null];

    // Firestore onSnapshot listeners push live updates into the React Query cache;
    // useQuery just exposes that cache as regular query state to the rest of the app.
    const { data: userData = EMPTY_USER_DATA, isLoading } = useQuery({
        queryKey: userDataKey,
        queryFn: () => EMPTY_USER_DATA,
        enabled: !!user?.uid,
        staleTime: Infinity,
    });

    const { data: duaRequests = [] } = useQuery<DuaRequest[]>({
        queryKey: duaRequestsKey,
        queryFn: () => [],
        enabled: !!user?.uid,
        staleTime: Infinity,
    });

    // Last read lives on the device for everyone; signed-in users also sync it with Firestore.
    // Both sides are merged by timestamp, and whichever side is behind is brought up to date.
    const [localLastRead, setLocalLastRead] = useState<LastRead[]>([]);
    const [localLoaded, setLocalLoaded] = useState(false);
    // A snapshot has been seen, a cached one included: enough to show the account's data
    const [remoteReadyUid, setRemoteReadyUid] = useState<string | null>(null);
    // The server's copy has been seen: only then may the device copies be compared with it and sent
    const [serverReadyUid, setServerReadyUid] = useState<string | null>(null);
    // The account's copy kept on the device, shown until a snapshot arrives, and the changes it doesn't have yet
    const [stored, setStored] = useState<{ uid: string; copy: UserDataLists | null; ops: UserDataOp[] } | null>(null);

    useEffect(() => {
        AsyncStorage.getItem(LAST_READ_STORAGE_KEY)
            .then((raw) => {
                if (raw) setLocalLastRead((current) => mergeLastRead(current, JSON.parse(raw)));
            })
            .catch((error) => console.error('Error reading local last read:', error))
            .finally(() => setLocalLoaded(true));
    }, []);

    useEffect(() => {
        if (!localLoaded) return;
        AsyncStorage.setItem(LAST_READ_STORAGE_KEY, JSON.stringify(localLastRead))
            .catch((error) => console.error('Error saving local last read:', error));
    }, [localLastRead, localLoaded]);

    // The mushaf page last read: same scheme, the newer of the device and account copies wins
    const [localPage, setLocalPage] = useState<QuranPagePosition | null>(null);
    const [localPageLoaded, setLocalPageLoaded] = useState(false);

    useEffect(() => {
        AsyncStorage.getItem(QURAN_PAGE_STORAGE_KEY)
            .then((raw) => {
                if (!raw) return;
                const parsed = JSON.parse(raw);
                // Older versions stored the bare page number
                const position: QuranPagePosition = typeof parsed === 'number' ? { page: parsed, timestamp: 0 } : parsed;
                setLocalPage((current) => ((current?.timestamp ?? -1) > position.timestamp ? current : position));
            })
            .catch((error) => console.error('Error reading local quran page:', error))
            .finally(() => setLocalPageLoaded(true));
    }, []);

    useEffect(() => {
        if (!localPageLoaded || !localPage) return;
        AsyncStorage.setItem(QURAN_PAGE_STORAGE_KEY, JSON.stringify(localPage))
            .catch((error) => console.error('Error saving local quran page:', error));
    }, [localPage, localPageLoaded]);

    // Bookmarks (with their notes) work signed out too: kept on the device, and moved into the account on sign-in
    const [localBookmarks, setLocalBookmarks] = useState<Bookmark[]>([]);
    const [localBookmarksLoaded, setLocalBookmarksLoaded] = useState(false);
    const localBookmarksRef = useRef<Bookmark[]>([]);
    localBookmarksRef.current = localBookmarks;

    useEffect(() => {
        readStored(BOOKMARKS_STORAGE_KEY)
            .then((saved) => {
                if (Array.isArray(saved)) setLocalBookmarks((current) => mergeBookmarks(current, saved));
                // Not after a failed read: saving would replace the bookmarks that could not be read
                setLocalBookmarksLoaded(true);
            })
            .catch((error) => console.error('Error reading local bookmarks:', error));
    }, []);

    useEffect(() => {
        if (!localBookmarksLoaded) return;
        AsyncStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(localBookmarks))
            .catch((error) => console.error('Error saving local bookmarks:', error));
    }, [localBookmarks, localBookmarksLoaded]);

    // The fasting log, kaza tracker, personal hatims and my verses live in their own services; signed in, they sync with the account too
    useEffect(() => startFastingKazaSync(user?.uid ?? null), [user?.uid]);
    useEffect(() => startPersonalHatimSync(user?.uid ?? null), [user?.uid]);
    useEffect(() => startMyVersesSync(user?.uid ?? null), [user?.uid]);

    const setOps = useCallback((uid: string, ops: UserDataOp[]) => {
        setStored((current) => ({ uid, copy: current?.uid === uid ? current.copy : null, ops }));
    }, []);

    /** Sends the waiting changes; false when some are still waiting (offline) */
    const sendChanges = useCallback(async (uid: string): Promise<boolean> => {
        try {
            const sent = await sendPendingOps(uid, cleanUserData);
            if (!sent) return (await loadPendingOps(uid)).length === 0;
            // Shown before the snapshot with it arrives, so the sent changes don't blink away
            queryClient.setQueryData<UserData>(['userData', uid], (old) => old && { ...old, ...sent.lists });
            queryClient.setQueryData<DuaRequest[]>(['duaRequests', uid], (old) => old?.filter(r => !sent.requestIds.includes(r.id)));
            setStored({ uid, copy: sent.lists, ops: sent.pending });
            return sent.pending.length === 0;
        } catch (error) {
            console.error('Error saving user data:', error);
            return false;
        }
    }, [queryClient]);

    const queueChanges = useCallback(async (uid: string, changes: UserDataChange[]) => {
        setOps(uid, await queueUserDataChanges(uid, changes));
        // Not awaited: offline it only settles much later, and the change is already saved
        void sendChanges(uid);
    }, [setOps, sendChanges]);

    useEffect(() => {
        const uid = user?.uid;
        if (!uid) {
            setStored(null);
            return;
        }
        let active = true;
        void Promise.all([loadUserDataCopy(uid), loadPendingOps(uid).catch(() => [])]).then(([copy, ops]) => {
            if (active) setStored({ uid, copy, ops });
        });
        return () => { active = false; };
    }, [user?.uid]);

    useEffect(() => {
        if (!user?.uid) {
            queryClient.setQueryData(userDataKey, EMPTY_USER_DATA);
            queryClient.setQueryData(duaRequestsKey, []);
            setRemoteReadyUid(null);
            setServerReadyUid(null);
            return;
        }

        const uid = user.uid;
        const userDocRef = doc(db, 'users', uid, 'data', 'userData');
        // Whether the document has been seen, to tell a deleted one from one never made
        let seen = false;
        // Metadata changes too: without them a cached copy equal to the server's is never reported as the server's
        const unsubUserData = onSnapshot(userDocRef, { includeMetadataChanges: true }, (snapshot) => {
            if (snapshot.exists()) {
                seen = true;
                const data = cleanUserData(snapshot.data());
                queryClient.setQueryData(userDataKey, data);
                setRemoteReadyUid(uid);
                if (snapshot.metadata.fromCache) return;
                setServerReadyUid(uid);
                void saveUserDataCopy(uid, data);
                // Back online (or started): send what is waiting
                loadPendingOps(uid).then((ops) => {
                    setOps(uid, ops);
                    if (ops.length > 0) void sendChanges(uid);
                }).catch((error) => console.error('Error reading the waiting changes:', error));
            } else if (snapshot.metadata.fromCache) {
                return;
            } else if (seen) {
                // The account is being deleted (deleteUserData): stop syncing, so nothing is sent back
                setRemoteReadyUid(null);
                setServerReadyUid(null);
            } else {
                setDoc(userDocRef, EMPTY_USER_DATA).catch(error => console.error('Error creating user data:', error));
                setRemoteReadyUid(uid);
                setServerReadyUid(uid);
            }
        }, (error) => {
            console.error('Error listening to user data:', error);
        });

        const requestsRef = collection(db, 'users', user.uid, 'duaRequests');
        // Every stored request is pending: accepting or rejecting one deletes it
        const q = query(requestsRef, orderBy('createdAt', 'desc'), limit(MAX_DUA_REQUESTS));
        const unsubRequests = onSnapshot(q, (snapshot) => {
            const requests: DuaRequest[] = [];
            snapshot.forEach((d) => requests.push({ id: d.id, ...d.data() } as DuaRequest));
            queryClient.setQueryData(duaRequestsKey, requests);
        }, (error) => {
            console.error('Error listening to dua requests:', error);
        });

        return () => {
            unsubUserData();
            unsubRequests();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.uid]);

    const remoteLastRead = userData.lastRead;
    const remoteReady = !!user?.uid && remoteReadyUid === user.uid;
    const serverReady = !!user?.uid && serverReadyUid === user.uid;
    const own = stored && stored.uid === user?.uid ? stored : null;
    // The account's bookmarks and duas (the device's copy until a snapshot arrives) with the changes still waiting
    const account = useMemo(
        () => applyUserDataOps((remoteReady ? { bookmarks: userData.bookmarks, duaList: userData.duaList ?? [] } : own?.copy) ?? { bookmarks: [], duaList: [] }, own?.ops ?? []),
        [remoteReady, userData, own],
    );
    const duaList = account.duaList;
    const remoteBookmarks = account.bookmarks;
    const acceptedIds = useMemo(
        () => new Set((own?.ops ?? []).flatMap(op => (op.type === 'addDua' && op.requestId ? [op.requestId] : []))),
        [own],
    );
    const openDuaRequests = useMemo(() => duaRequests.filter(r => !acceptedIds.has(r.id)), [duaRequests, acceptedIds]);
    const lastRead = useMemo(() => mergeLastRead(localLastRead, remoteLastRead), [localLastRead, remoteLastRead]);

    useEffect(() => {
        if (!localLoaded) return;
        if (!sameLastRead(lastRead, localLastRead)) setLocalLastRead(lastRead);
        // Wait for the server's copy so the device copy never overwrites newer cloud data
        if (user?.uid && serverReady && !sameLastRead(lastRead, remoteLastRead)) {
            setDoc(doc(db, 'users', user.uid, 'data', 'userData'), { lastRead }, { merge: true })
                .catch((error) => console.error('Error syncing last read:', error));
        }
    }, [lastRead, localLastRead, remoteLastRead, localLoaded, serverReady, user?.uid]);

    const remotePage = userData.quranPage ?? null;
    const newestPage = (remotePage?.timestamp ?? -1) > (localPage?.timestamp ?? -1) ? remotePage : localPage;

    useEffect(() => {
        if (!localPageLoaded || !remoteReady || !user?.uid) return;
        if (remotePage && remotePage.timestamp >= (localPage?.timestamp ?? 0)) {
            if (remotePage.timestamp > (localPage?.timestamp ?? -1)) setLocalPage(remotePage);
        } else if (serverReady && localPage && localPage.timestamp > 0) {
            setDoc(doc(db, 'users', user.uid, 'data', 'userData'), { quranPage: localPage }, { merge: true })
                .catch((error) => console.error('Error syncing quran page:', error));
        }
    }, [localPage, remotePage, localPageLoaded, remoteReady, serverReady, user?.uid]);

    const saveQuranPage = useCallback((page: number) => {
        setLocalPage((current) => (current?.page === page ? current : { page, timestamp: Date.now() }));
    }, []);

    // Signed in: the account's bookmarks, plus any device ones not moved yet (they are on the next write).
    // Duplicates in stored data (one verse saved twice) are shown once.
    const bookmarks = useMemo(
        () => (user?.uid ? mergeBookmarks(remoteBookmarks, localBookmarks) : mergeBookmarks(localBookmarks)),
        [user?.uid, remoteBookmarks, localBookmarks],
    );
    const bookmarksByVerse = useMemo(() => new Map(bookmarks.map((b) => [bookmarkKey(b), b])), [bookmarks]);

    // Signing out: the waiting changes must reach the account before the device copies go
    useEffect(() => {
        const uid = user?.uid;
        if (!uid) return undefined;
        return onSignOutFlush(async () => (await sendChanges(uid)) && serverReady && localBookmarksRef.current.length === 0);
    }, [user?.uid, serverReady, sendChanges]);

    // Signed in with bookmarks saved on the device: they become changes to the account
    useEffect(() => {
        const uid = user?.uid;
        if (!uid || !localBookmarksLoaded || localBookmarks.length === 0) return;
        const moved = localBookmarks;
        queueChanges(uid, addBookmarkChanges(moved))
            .then(() => setLocalBookmarks((current) => current.filter(b => !moved.includes(b))))
            .catch((error) => console.error('Error moving bookmarks:', error));
    }, [user?.uid, localBookmarksLoaded, localBookmarks, queueChanges]);

    /** Signed out a change goes to the device's list; signed in it is queued for the account */
    const changeBookmarks = async (changes: UserDataChange[]) => {
        const uid = user?.uid;
        if (!uid) {
            setLocalBookmarks((current) => applyUserDataOps(
                { bookmarks: mergeBookmarks(current), duaList: [] },
                changes.map((change, i) => ({ ...change, id: `${i}` })),
            ).bookmarks);
            return;
        }
        try {
            await queueChanges(uid, changes);
        } catch (error) {
            console.error('Error saving bookmarks:', error);
        }
    };

    const addBookmark = async (surahNumber: number, verseNumber: number, surahName: string, verseText: string, note?: string) => {
        if (!surahNumber || !verseNumber || !surahName) {
            console.error('Invalid bookmark data:', { surahNumber, verseNumber, surahName });
            return;
        }
        if (bookmarksByVerse.has(bookmarkKey({ surahNumber, verseNumber }))) return;
        const verse = { surahNumber, verseNumber, surahName, verseText };
        await changeBookmarks([{ type: 'addBookmark', bookmark: createBookmark(verse, Date.now(), note) }]);
    };

    const removeChange = (bookmark: Bookmark): UserDataChange => ({
        type: 'removeBookmark', surahNumber: bookmark.surahNumber, verseNumber: bookmark.verseNumber, seen: bookmarkStamp(bookmark),
    });

    const removeBookmark = async (bookmarkId: string) => {
        const bookmark = bookmarks.find((b) => b.id === bookmarkId);
        if (!bookmark) return;
        await changeBookmarks([removeChange(bookmark)]);
    };

    const restoreBookmark = async (bookmark: Bookmark) => {
        const current = bookmarksByVerse.get(bookmarkKey(bookmark));
        await changeBookmarks([...(current ? [removeChange(current)] : []), { type: 'addBookmark', bookmark }]);
    };

    const updateBookmarkNote = async (
        surahNumber: number, verseNumber: number, note: string, verse?: Pick<VerseInfo, 'surahName' | 'verseText'>,
    ) => {
        const existing = bookmarksByVerse.get(bookmarkKey({ surahNumber, verseNumber }));
        if (existing) {
            if (cleanNote(existing.note) === cleanNote(note)) return;
            await changeBookmarks([{ type: 'setNote', surahNumber, verseNumber, note, seen: bookmarkStamp(existing), at: Date.now() }]);
        } else if (verse) {
            const bookmark = createBookmark({ surahNumber, verseNumber, ...verse }, Date.now(), note);
            await changeBookmarks([{ type: 'addBookmark', bookmark }]);
        }
    };

    const getBookmark = useCallback((surahNumber: number, verseNumber: number): Bookmark | undefined =>
        bookmarksByVerse.get(bookmarkKey({ surahNumber, verseNumber })), [bookmarksByVerse]);
    const bookmarkMethods = useStableMethods({ addBookmark, removeBookmark, updateBookmarkNote });
    const verseBookmarks = useMemo(() => ({ getBookmark, ...bookmarkMethods }), [getBookmark, bookmarkMethods]);

    const isBookmarked = (surahNumber: number, verseNumber: number): boolean => !!getBookmark(surahNumber, verseNumber);

    const addToLastRead = useCallback(async (surahNumber: number, verseNumber: number, surahName: string, verseText: string) => {
        if (!surahNumber || !verseNumber || !surahName) {
            console.error('Invalid last read data:', { surahNumber, verseNumber, surahName });
            return;
        }

        const newLastRead: LastRead = {
            surahNumber,
            verseNumber,
            surahName,
            verseText: verseText.substring(0, 100) + (verseText.length > 100 ? '...' : ''),
            timestamp: Date.now(),
            url: `surah/${surahNumber}/verse/${verseNumber}`,
        };

        setLocalLastRead((current) => mergeLastRead([newLastRead], current));
    }, []);

    const changeDuas = async (changes: UserDataChange[], errorText: string) => {
        if (!user?.uid) return;
        try {
            await queueChanges(user.uid, changes);
        } catch (error) {
            console.error(errorText, error);
        }
    };

    const addDua = async (person: string, topic: string, isPersonal: boolean) => {
        const newDua: DuaItem = {
            id: Date.now().toString(),
            person,
            topic,
            isChecked: false,
            isPersonal,
            createdAt: Date.now(),
        };
        await changeDuas([{ type: 'addDua', dua: newDua }], 'Error adding dua:');
    };

    const updateDua = async (duaId: string, updates: Partial<DuaItem>) => {
        await changeDuas([{ type: 'updateDua', duaId, updates }], 'Error updating dua:');
    };

    const deleteDua = async (duaId: string) => {
        await changeDuas([{ type: 'deleteDua', duaId }], 'Error deleting dua:');
    };

    const restartDuas = async () => {
        await changeDuas(
            duaList.filter(dua => dua.isChecked).map(dua => ({ type: 'updateDua', duaId: dua.id, updates: { isChecked: false } })),
            'Error restarting duas:',
        );
    };

    const rejectDuaRequestMutation = useMutation({
        mutationFn: async (requestId: string) => {
            if (!user?.uid) return;
            const requestRef = doc(db, 'users', user.uid, 'duaRequests', requestId);
            await deleteDoc(requestRef);
        },
    });

    // Adding the dua and removing the request are one transaction
    const acceptDuaRequest = async (request: DuaRequest) => {
        await changeDuas([{ type: 'addDua', dua: duaFromRequest(request, Date.now()), requestId: request.id }], 'Error accepting dua request:');
    };

    const rejectDuaRequest = async (requestId: string) => {
        if (!user?.uid) return;
        try {
            await rejectDuaRequestMutation.mutateAsync(requestId);
        } catch (error) {
            console.error('Error rejecting dua request:', error);
        }
    };

    const rejectAllDuaRequests = async () => {
        if (!user?.uid) return;
        await inChunks(openDuaRequests, request => rejectDuaRequest(request.id));
    };

    const contextValue: UserDataContextType = {
        bookmarks,
        lastRead,
        duaList,
        duaRequests: openDuaRequests,
        addBookmark,
        removeBookmark,
        restoreBookmark,
        updateBookmarkNote,
        getBookmark,
        isBookmarked,
        quranPage: newestPage?.page ?? null,
        quranPageReady: localPageLoaded && (!user?.uid || remoteReady),
        saveQuranPage,
        addToLastRead,
        addDua,
        updateDua,
        deleteDua,
        restartDuas,
        acceptDuaRequest,
        rejectDuaRequest,
        rejectAllDuaRequests,
        loading: !!user?.uid && isLoading,
    };

    return (
        <UserDataContext.Provider value={contextValue}>
            <VerseBookmarksContext.Provider value={verseBookmarks}>{children}</VerseBookmarksContext.Provider>
        </UserDataContext.Provider>
    );
};

export const useUserData = (): UserDataContextType => {
    const context = useContext(UserDataContext);
    if (!context) {
        throw new Error('useUserData must be used within UserDataProvider');
    }
    return context;
};

/** The verse bookmarks alone: a list of verse cards redraws when they change, not on every last read place saved */
export const useVerseBookmarks = (): VerseBookmarksContextType => {
    const context = useContext(VerseBookmarksContext);
    if (!context) throw new Error('useVerseBookmarks must be used within UserDataProvider');
    return context;
};
