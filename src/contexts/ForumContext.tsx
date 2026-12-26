import React, { createContext, useContext, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addDoc, collection, doc, getDoc, getDocs, increment, limit, orderBy, query, where, writeBatch } from '@/services/firestore';
import { db } from '@/services/firebase';
import { useAuth } from './AuthContext';
import { Post, Thread, VerseMention } from '@/types';

type CreateThreadInput = { title: string; body: string; mentions: VerseMention[] };
type CreatePostInput = { threadId: string; body: string; mentions: VerseMention[] };

type ForumContextType = {
  minIntervalMs: number;
  tooSoon: () => boolean;
  markNow: () => void;
};

const ForumContext = createContext<ForumContextType | undefined>(undefined);

export const ForumProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const lastActionAtRef = useRef<number>(0);
  const [minIntervalMs] = useState(5000); // 5s simple client-side rate-limit

  const tooSoon = () => Date.now() - lastActionAtRef.current < minIntervalMs;
  const markNow = () => { lastActionAtRef.current = Date.now(); };

  const value: ForumContextType = { minIntervalMs, tooSoon, markNow };
  return <ForumContext.Provider value={value}>{children}</ForumContext.Provider>;
};

const useForumRateLimit = () => {
  const ctx = useContext(ForumContext);
  if (!ctx) throw new Error('useForum hooks must be used within ForumProvider');
  return ctx;
};

// Rows from before firestore.rules checked their shape may hold anything, and a map in place of text crashes the page
const text = (value: unknown) => (typeof value === 'string' ? value : '');
const toThread = (id: string, data: any): Thread =>
  ({ ...data, id, title: text(data.title), body: text(data.body), authorName: text(data.authorName), replyCount: Number(data.replyCount) || 0 });
const toPost = (id: string, data: any): Post => ({ ...data, id, body: text(data.body), authorName: text(data.authorName) });

const fetchThreads = async (pageSize: number): Promise<Thread[]> => {
  const q = query(collection(db, 'threads'), orderBy('updatedAt', 'desc'), limit(pageSize));
  const snap = await getDocs(q);
  const out: Thread[] = [];
  snap.forEach(d => out.push(toThread(d.id, d.data())));
  return out;
};

const fetchPosts = async (threadId: string, pageSize: number): Promise<Post[]> => {
  const q = query(collection(db, 'posts'), where('threadId', '==', threadId), orderBy('createdAt', 'asc'), limit(pageSize));
  const snap = await getDocs(q);
  const out: Post[] = [];
  snap.forEach(d => out.push(toPost(d.id, d.data())));
  return out;
};

export const useThreads = (pageSize: number = 20) => {
  return useQuery({
    queryKey: ['forum', 'threads', pageSize],
    queryFn: () => fetchThreads(pageSize),
    placeholderData: (prev) => prev ?? [],
  });
};

const fetchThread = async (threadId: string): Promise<Thread | null> => {
  const snap = await getDoc(doc(db, 'threads', threadId));
  return snap.exists() ? toThread(snap.id, snap.data()) : null;
};

/** One thread, for its page (also opened straight from a /forum/... link, where the list isn't loaded) */
export const useThread = (threadId: string | undefined) => {
  return useQuery({
    queryKey: ['forum', 'thread', threadId],
    queryFn: () => fetchThread(threadId as string),
    enabled: !!threadId,
  });
};

export const usePosts = (threadId: string | undefined, pageSize: number = 50) => {
  return useQuery({
    queryKey: ['forum', 'posts', threadId, pageSize],
    queryFn: () => fetchPosts(threadId as string, pageSize),
    enabled: !!threadId,
    placeholderData: (prev) => prev ?? [],
  });
};

export const useCreateThread = () => {
  const { user, userProfile } = useAuth();
  const { tooSoon, markNow } = useForumRateLimit();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ title, body, mentions }: CreateThreadInput) => {
      if (!user?.uid) return null;
      if (tooSoon()) return null;
      const payload = {
        authorId: user.uid,
        authorName: userProfile?.displayName || user.displayName || 'User',
        title: title.trim(),
        body: body.trim(),
        mentions: (mentions || []).map(m => ({ surahNumber: m.surahNumber, verseNumber: m.verseNumber })),
        createdAt: Date.now(),
        updatedAt: Date.now(),
        replyCount: 0,
      };
      const ref = await addDoc(collection(db, 'threads'), payload);
      markNow();
      return ref.id;
    },
    onSuccess: (id) => {
      if (id) void queryClient.invalidateQueries({ queryKey: ['forum', 'threads'] });
    },
  });
};

export const useCreatePost = () => {
  const { user, userProfile } = useAuth();
  const { tooSoon, markNow } = useForumRateLimit();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ threadId, body, mentions }: CreatePostInput) => {
      if (!user?.uid) return null;
      if (tooSoon()) return null;
      const payload = {
        threadId,
        authorId: user.uid,
        authorName: userProfile?.displayName || user.displayName || 'User',
        body: body.trim(),
        mentions: (mentions || []).map(m => ({ surahNumber: m.surahNumber, verseNumber: m.verseNumber })),
        createdAt: Date.now(),
      };
      // One commit: firestore.rules lets a thread move up only together with the new post it names
      const ref = doc(collection(db, 'posts'));
      const batch = writeBatch(db);
      batch.set(ref, payload);
      batch.update(doc(db, 'threads', threadId), { updatedAt: Date.now(), replyCount: increment(1), lastPostId: ref.id });
      await batch.commit();
      markNow();
      return ref.id;
    },
    onSuccess: (id, variables) => {
      if (id) {
        void queryClient.invalidateQueries({ queryKey: ['forum', 'posts', variables.threadId] });
        void queryClient.invalidateQueries({ queryKey: ['forum', 'threads'] });
        void queryClient.invalidateQueries({ queryKey: ['forum', 'thread', variables.threadId] });
      }
    },
  });
};
