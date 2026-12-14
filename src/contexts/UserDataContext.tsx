import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { doc, getDoc, setDoc, updateDoc, arrayUnion } from 'firebase/firestore';
import { db } from '@/services/firebase';
import { useAuth } from './AuthContext';
import { useViewAs } from './ViewAsContext';
import { Bookmark, LastRead, QuranPagePosition, UserData, DuaItem, DuaRequest } from '@/types';
import { collection, onSnapshot, query, where, deleteDoc } from 'firebase/firestore';
import {
    bookmarkKey, mergeBookmarks, VerseInfo, withBookmark, withNote, withoutBookmark, withRestoredBookmark,
} from '@/utils/bookmarks';
import { startFastingKazaSync } from '@/services/fastingKazaSync';
import { startPersonalHatimSync } from '@/services/personalHatimSync';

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
    acceptDuaRequest: (request: DuaRequest) => Promise<void>;
    rejectDuaRequest: (requestId: string) => Promise<void>;
    loading: boolean;
};

const UserDataContext = createContext<UserDataContextType | undefined>(undefined);

const EMPTY_USER_DATA: UserData = { bookmarks: [], lastRead: [], duaList: [] };

const LAST_READ_STORAGE_KEY = 'quran_app_last_read';
const BOOKMARKS_STORAGE_KEY = 'quran_app_bookmarks';
const QURAN_PAGE_STORAGE_KEY = 'quranPageLastPage';
const MAX_LAST_READ = 5;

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
    const { viewAs } = useViewAs();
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
    const [remoteReadyUid, setRemoteReadyUid] = useState<string | null>(null);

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
        AsyncStorage.getItem(BOOKMARKS_STORAGE_KEY)
            .then((raw) => {
                if (raw) setLocalBookmarks((current) => mergeBookmarks(current, JSON.parse(raw)));
            })
            .catch((error) => console.error('Error reading local bookmarks:', error))
            .finally(() => setLocalBookmarksLoaded(true));
    }, []);

    useEffect(() => {
        if (!localBookmarksLoaded) return;
        AsyncStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(localBookmarks))
            .catch((error) => console.error('Error saving local bookmarks:', error));
    }, [localBookmarks, localBookmarksLoaded]);

    // The fasting log, kaza tracker and personal hatims live in their own services; signed in, they sync with the account too
    useEffect(() => startFastingKazaSync(user?.uid ?? null), [user?.uid]);
    useEffect(() => startPersonalHatimSync(user?.uid ?? null), [user?.uid]);

    useEffect(() => {
        if (!user?.uid) {
            queryClient.setQueryData(userDataKey, EMPTY_USER_DATA);
            queryClient.setQueryData(duaRequestsKey, []);
            return;
        }

        const userDocRef = doc(db, 'users', user.uid, 'data', 'userData');
        const unsubUserData = onSnapshot(userDocRef, (snapshot) => {
            if (snapshot.exists()) {
                const data = snapshot.data() as UserData;
                queryClient.setQueryData(userDataKey, {
                    bookmarks: data.bookmarks || [],
                    lastRead: data.lastRead || [],
                    quranPage: data.quranPage,
                    duaList: data.duaList || [],
                });
                setRemoteReadyUid(user.uid);
            } else if (!snapshot.metadata.fromCache) {
                setDoc(userDocRef, EMPTY_USER_DATA);
                setRemoteReadyUid(user.uid);
            }
        }, (error) => {
            console.error('Error listening to user data:', error);
        });

        const requestsRef = collection(db, 'users', user.uid, 'duaRequests');
        // Equality plus orderBy on another field would need a composite index, so sort on the client instead
        const q = query(requestsRef, where('status', '==', 'pending'));
        const unsubRequests = onSnapshot(q, (snapshot) => {
            const requests: DuaRequest[] = [];
            snapshot.forEach((d) => requests.push({ id: d.id, ...d.data() } as DuaRequest));
            requests.sort((a, b) => b.createdAt - a.createdAt);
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

    const { duaList = [] } = userData;
    const remoteBookmarks = userData.bookmarks;
    const remoteLastRead = userData.lastRead;
    const remoteReady = !!user?.uid && remoteReadyUid === user.uid;
    const lastRead = useMemo(() => mergeLastRead(localLastRead, remoteLastRead), [localLastRead, remoteLastRead]);

    useEffect(() => {
        if (!localLoaded) return;
        if (!sameLastRead(lastRead, localLastRead)) setLocalLastRead(lastRead);
        // Wait for the first Firestore snapshot so the device copy never overwrites newer cloud data
        if (user?.uid && remoteReady && !sameLastRead(lastRead, remoteLastRead)) {
            setDoc(doc(db, 'users', user.uid, 'data', 'userData'), { lastRead }, { merge: true })
                .catch((error) => console.error('Error syncing last read:', error));
        }
    }, [lastRead, localLastRead, remoteLastRead, localLoaded, remoteReady, user?.uid]);

    const remotePage = userData.quranPage ?? null;
    const newestPage = (remotePage?.timestamp ?? -1) > (localPage?.timestamp ?? -1) ? remotePage : localPage;

    useEffect(() => {
        if (!localPageLoaded || !remoteReady || !user?.uid) return;
        if (remotePage && remotePage.timestamp >= (localPage?.timestamp ?? 0)) {
            if (remotePage.timestamp > (localPage?.timestamp ?? -1)) setLocalPage(remotePage);
        } else if (localPage && localPage.timestamp > 0) {
            setDoc(doc(db, 'users', user.uid, 'data', 'userData'), { quranPage: localPage }, { merge: true })
                .catch((error) => console.error('Error syncing quran page:', error));
        }
    }, [localPage, remotePage, localPageLoaded, remoteReady, user?.uid]);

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

    /**
     * Applies a change to the bookmark list. Signed out it changes the device copy. Signed in it rewrites the account's
     * `bookmarks` array from the cached snapshot (works offline, unlike a transaction), folding in the device's
     * bookmarks, which are then cleared.
     */
    const changeBookmarks = useCallback(async (change: (list: Bookmark[]) => Bookmark[]) => {
        const uid = user?.uid;
        if (!uid) {
            setLocalBookmarks((current) => change(mergeBookmarks(current)));
            return;
        }
        const userDocRef = doc(db, 'users', uid, 'data', 'userData');
        const key = ['userData', uid];
        try {
            // Before the first snapshot the cache is empty: read the document so cloud bookmarks are never overwritten
            const remote = remoteReadyUid === uid
                ? queryClient.getQueryData<UserData>(key)?.bookmarks ?? []
                : ((await getDoc(userDocRef)).data() as UserData | undefined)?.bookmarks ?? [];
            const moved = localBookmarksRef.current;
            const next = change(mergeBookmarks(remote, moved));
            queryClient.setQueryData<UserData>(key, (old) => ({ ...(old ?? EMPTY_USER_DATA), bookmarks: next }));
            if (moved.length > 0) setLocalBookmarks([]);
            await setDoc(userDocRef, { bookmarks: next }, { merge: true }).catch((error) => {
                // Not saved: keep the device's bookmarks so nothing is lost
                if (moved.length > 0) setLocalBookmarks((current) => mergeBookmarks(current, moved));
                throw error;
            });
        } catch (error) {
            console.error('Error saving bookmarks:', error);
        }
    }, [user?.uid, remoteReadyUid, queryClient]);

    // Signed in with bookmarks saved on the device: move them into the account once its data has loaded
    // Tried once per sign-in: a failed write restores the device list, which must not re-trigger the move
    const bookmarkMoveUidRef = useRef<string | null>(null);
    useEffect(() => {
        if (!user?.uid) {
            bookmarkMoveUidRef.current = null;
            return;
        }
        if (remoteReady && localBookmarksLoaded && localBookmarks.length > 0 && bookmarkMoveUidRef.current !== user.uid) {
            bookmarkMoveUidRef.current = user.uid;
            changeBookmarks((list) => list);
        }
    }, [user?.uid, remoteReady, localBookmarksLoaded, localBookmarks.length, changeBookmarks]);

    const addBookmark = async (surahNumber: number, verseNumber: number, surahName: string, verseText: string, note?: string) => {
        if (!surahNumber || !verseNumber || !surahName) {
            console.error('Invalid bookmark data:', { surahNumber, verseNumber, surahName });
            return;
        }
        const verse = { surahNumber, verseNumber, surahName, verseText };
        await changeBookmarks((list) => withBookmark(list, verse, Date.now(), note));
    };

    const removeBookmark = async (bookmarkId: string) => {
        const bookmark = bookmarks.find((b) => b.id === bookmarkId);
        if (!bookmark) return;
        await changeBookmarks((list) => withoutBookmark(list, bookmark.surahNumber, bookmark.verseNumber));
    };

    const restoreBookmark = async (bookmark: Bookmark) => {
        await changeBookmarks((list) => withRestoredBookmark(list, bookmark));
    };

    const updateBookmarkNote = async (
        surahNumber: number, verseNumber: number, note: string, verse?: Pick<VerseInfo, 'surahName' | 'verseText'>,
    ) => {
        const info = verse ? { surahNumber, verseNumber, ...verse } : undefined;
        await changeBookmarks((list) => withNote(list, surahNumber, verseNumber, note, Date.now(), info));
    };

    const getBookmark = (surahNumber: number, verseNumber: number): Bookmark | undefined =>
        bookmarksByVerse.get(bookmarkKey({ surahNumber, verseNumber }));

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

    const addDuaMutation = useMutation({
        mutationFn: async (newDua: DuaItem) => {
            if (!user?.uid) return;
            const userDocRef = doc(db, 'users', user.uid, 'data', 'userData');
            await updateDoc(userDocRef, { duaList: arrayUnion(newDua) });
        },
    });

    const addDua = async (person: string, topic: string, isPersonal: boolean) => {
        if (!user?.uid) return;
        const newDua: DuaItem = {
            id: Date.now().toString(),
            person,
            topic,
            isChecked: false,
            isPersonal,
            createdAt: Date.now(),
        };
        try {
            await addDuaMutation.mutateAsync(newDua);
        } catch (error) {
            console.error('Error adding dua:', error);
        }
    };

    const setDuaListMutation = useMutation({
        mutationFn: async (updatedDuaList: DuaItem[]) => {
            if (!user?.uid) return;
            const userDocRef = doc(db, 'users', user.uid, 'data', 'userData');
            await updateDoc(userDocRef, { duaList: updatedDuaList });
        },
    });

    const updateDua = async (duaId: string, updates: Partial<DuaItem>) => {
        if (!user?.uid) return;
        const updatedDuaList = duaList.map(dua => dua.id === duaId ? { ...dua, ...updates } : dua);
        try {
            await setDuaListMutation.mutateAsync(updatedDuaList);
        } catch (error) {
            console.error('Error updating dua:', error);
        }
    };

    const deleteDua = async (duaId: string) => {
        if (!user?.uid) return;
        const updatedDuaList = duaList.filter(dua => dua.id !== duaId);
        try {
            await setDuaListMutation.mutateAsync(updatedDuaList);
        } catch (error) {
            console.error('Error deleting dua:', error);
        }
    };

    const rejectDuaRequestMutation = useMutation({
        mutationFn: async (requestId: string) => {
            if (!user?.uid) return;
            const requestRef = doc(db, 'users', user.uid, 'duaRequests', requestId);
            await deleteDoc(requestRef);
        },
    });

    const acceptDuaRequest = async (request: DuaRequest) => {
        if (!user?.uid) return;
        try {
            // Call the mutation directly so a failed save throws and the request is kept
            await addDuaMutation.mutateAsync({
                id: Date.now().toString(),
                person: request.requesterName,
                topic: request.topic,
                isChecked: false,
                isPersonal: false,
                createdAt: Date.now(),
            });
            await rejectDuaRequestMutation.mutateAsync(request.id);
        } catch (error) {
            console.error('Error accepting dua request:', error);
        }
    };

    const rejectDuaRequest = async (requestId: string) => {
        if (!user?.uid) return;
        try {
            await rejectDuaRequestMutation.mutateAsync(requestId);
        } catch (error) {
            console.error('Error rejecting dua request:', error);
        }
    };

    // Admin viewing another user: that user's data, read-only, nothing merged with this device
    const [viewed, setViewed] = useState<{ uid: string; data: UserData; requests: DuaRequest[] } | null>(null);
    useEffect(() => {
        setViewed(null);
        if (!viewAs) return;
        const uid = viewAs.uid;
        const unsubData = onSnapshot(doc(db, 'users', uid, 'data', 'userData'), (snapshot) => {
            const data = (snapshot.data() as UserData | undefined) ?? EMPTY_USER_DATA;
            setViewed((current) => ({ uid, requests: current?.uid === uid ? current.requests : [], data }));
        }, (error) => console.error('Error reading viewed user data:', error));
        const unsubRequests = onSnapshot(query(collection(db, 'users', uid, 'duaRequests'), where('status', '==', 'pending')), (snapshot) => {
            const requests: DuaRequest[] = [];
            snapshot.forEach((d) => requests.push({ id: d.id, ...d.data() } as DuaRequest));
            requests.sort((a, b) => b.createdAt - a.createdAt);
            setViewed((current) => ({ uid, data: current?.uid === uid ? current.data : EMPTY_USER_DATA, requests }));
        }, (error) => console.error('Error reading viewed dua requests:', error));
        return () => {
            unsubData();
            unsubRequests();
        };
    }, [viewAs]);

    const viewedValue = useMemo<UserDataContextType | null>(() => {
        if (!viewAs) return null;
        const data = viewed?.uid === viewAs.uid ? viewed.data : EMPTY_USER_DATA;
        const viewedBookmarks = mergeBookmarks(data.bookmarks || []);
        const byVerse = new Map(viewedBookmarks.map((b) => [bookmarkKey(b), b]));
        const get = (surahNumber: number, verseNumber: number) => byVerse.get(bookmarkKey({ surahNumber, verseNumber }));
        const noop = async () => {};
        return {
            bookmarks: viewedBookmarks,
            lastRead: mergeLastRead(data.lastRead || []),
            duaList: data.duaList || [],
            duaRequests: viewed?.uid === viewAs.uid ? viewed.requests : [],
            addBookmark: noop,
            removeBookmark: noop,
            restoreBookmark: noop,
            updateBookmarkNote: noop,
            getBookmark: get,
            isBookmarked: (surahNumber, verseNumber) => !!get(surahNumber, verseNumber),
            quranPage: data.quranPage?.page ?? null,
            quranPageReady: viewed?.uid === viewAs.uid,
            saveQuranPage: () => {},
            addToLastRead: noop,
            addDua: noop,
            updateDua: noop,
            deleteDua: noop,
            acceptDuaRequest: noop,
            rejectDuaRequest: noop,
            loading: viewed?.uid !== viewAs.uid,
        };
    }, [viewAs, viewed]);

    const contextValue: UserDataContextType = viewedValue ?? {
        bookmarks,
        lastRead,
        duaList,
        duaRequests,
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
        acceptDuaRequest,
        rejectDuaRequest,
        loading: !!user?.uid && isLoading,
    };

    return (
        <UserDataContext.Provider value={contextValue}>
            {children}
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
