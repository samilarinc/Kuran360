import {
    collection,
    doc,
    getDocs,
    getDoc,
    updateDoc,
    query,
    deleteDoc,
    where,
    orderBy,
    limit,
    runTransaction
} from '@/services/firestore';
import { db } from './firebase';
import { createWithQuota } from './quota';
import { Hatim, HatimPart } from '@/types';
import { isOwnerUid } from '@/constants/admin';
import { isAdminUid } from '@/services/roles';

/** The creator and the admin may edit a hatim and manage everyone's parts */
export const canManageHatim = (hatim: Hatim, userId?: string | null) =>
    !!userId && (hatim.creatorId === userId || isAdminUid(userId));

const HATIMS_COLLECTION = 'hatims';

/** Longest title and description firestore.rules accepts */
export const HATIM_TITLE_MAX = 200;
export const HATIM_DESCRIPTION_MAX = 5000;
/** Newest hatims fetched for the list; each one is a few KB */
const LIST_LIMIT = 300;
/** Parts renamed in one write, as firestore.rules allows */
const RENAME_BATCH = 8;

/** A hatim as stored, or null when it is too broken to show (documents from before firestore.rules checked them) */
const toHatim = (id: string, data: any): Hatim | null => {
    if (!Array.isArray(data?.parts) || data.parts.length !== 30 || !data.parts.every((part: any) => typeof part?.partNumber === 'number')) return null;
    const text = (value: unknown) => (typeof value === 'string' ? value : '');
    return {
        ...data,
        id,
        title: text(data.title),
        description: text(data.description),
        creatorName: text(data.creatorName),
        createdAt: Number(data.createdAt) || 0,
        parts: data.parts.map((part: any) => ({ ...part, claimedByName: typeof part.claimedByName === 'string' ? part.claimedByName : null })),
    };
};

/** Error whose message is an i18n key under `hatimErrors`, so screens can show it translated. */
export class HatimError extends Error {
    constructor(code: 'notFound' | 'locked' | 'alreadyClaimed' | 'notYourPart') {
        super(`hatimErrors.${code}`);
    }
}

/**
 * Reads the hatim and writes its updated parts in one transaction, so two people changing
 * different parts at the same time don't overwrite each other's claims.
 */
const updatePartsInTransaction = (
    hatimId: string,
    update: (hatim: Hatim) => { parts: HatimPart[]; extra?: Record<string, unknown> } | null,
): Promise<void> =>
    runTransaction(db, async transaction => {
        const docRef = doc(db, HATIMS_COLLECTION, hatimId);
        const snap = await transaction.get(docRef);
        if (!snap.exists()) throw new HatimError('notFound');
        const result = update({ id: snap.id, ...snap.data() } as Hatim);
        if (result) transaction.update(docRef, { parts: result.parts, ...result.extra });
    });

const updatePart = (hatimId: string, partNumber: number, change: (part: HatimPart, hatim: Hatim) => HatimPart) =>
    updatePartsInTransaction(hatimId, hatim => {
        if (hatim.isLocked) throw new HatimError('locked');
        const parts = hatim.parts.map(part => (part.partNumber === partNumber ? change(part, hatim) : part));
        return { parts, extra: { isCompleted: parts.every(p => p.isCompleted) } };
    });

export const HatimService = {
    async createHatim(title: string, description: string, creatorId: string, creatorName: string, deadline?: number, isPrivate: boolean = false): Promise<string> {
        const parts: HatimPart[] = Array.from({ length: 30 }, (_, i) => {
            const partNumber = i + 1;
            let totalPages = 20;
            if (partNumber === 1) totalPages = 21;
            if (partNumber === 30) totalPages = 23;

            return {
                partNumber,
                claimedById: null,
                claimedByName: null,
                claimedAt: 0,
                isCompleted: false,
                completedAt: 0,
                pagesRead: 0,
                totalPages
            };
        });

        const hatimData = {
            title,
            description,
            creatorId,
            creatorName,
            createdAt: Date.now(),
            parts,
            isCompleted: false,
            deadline: deadline || null,
            isPrivate,
            isLocked: false
        };

        const docRef = doc(collection(db, HATIMS_COLLECTION));
        await createWithQuota('hatim', creatorId, docRef, hatimData);
        return docRef.id;
    },

    async getHatims(userId?: string): Promise<Hatim[]> {
        const hatims = collection(db, HATIMS_COLLECTION);
        const newest = [orderBy('createdAt', 'desc'), limit(LIST_LIMIT)] as const;
        // The owner sees every hatim, private ones included; everyone else the public ones and their own.
        // The public query needs the (isPrivate, createdAt) index in firestore.indexes.json.
        const queries = isOwnerUid(userId)
            ? [query(hatims, ...newest)]
            : [
                query(hatims, where('isPrivate', '==', false), ...newest),
                ...(userId ? [query(hatims, where('creatorId', '==', userId), limit(LIST_LIMIT))] : []),
            ];
        const found = new Map<string, Hatim>();
        for (const snapshot of await Promise.all(queries.map(q => getDocs(q)))) {
            for (const item of snapshot.docs) {
                const hatim = toHatim(item.id, item.data());
                if (hatim) found.set(item.id, hatim);
            }
        }
        return [...found.values()].sort((a: Hatim, b: Hatim) => (b.createdAt || 0) - (a.createdAt || 0));
    },

    async getHatimById(id: string): Promise<Hatim | null> {
        const docRef = doc(db, HATIMS_COLLECTION, id);
        const docSnap = await getDoc(docRef);
        return docSnap.exists() ? toHatim(docSnap.id, docSnap.data()) : null;
    },

    claimPart(hatimId: string, partNumber: number, userId: string, userName: string): Promise<void> {
        return updatePart(hatimId, partNumber, part => {
            if (part.claimedById && part.claimedById !== userId) throw new HatimError('alreadyClaimed');
            // A free part released with pages read would be refused by the rules, so it starts over
            const free = part.claimedById ? part : { ...part, pagesRead: 0, isCompleted: false, completedAt: 0 };
            return { ...free, claimedById: userId, claimedByName: userName, claimedAt: Date.now() };
        });
    },

    unclaimPart(hatimId: string, partNumber: number, userId: string): Promise<void> {
        return updatePart(hatimId, partNumber, (part, hatim) => {
            if (part.claimedById !== userId && !canManageHatim(hatim, userId)) throw new HatimError('notYourPart');
            return { ...part, claimedById: null, claimedByName: null, claimedAt: 0, isCompleted: false, completedAt: 0, pagesRead: 0 };
        });
    },

    togglePartCompletion(hatimId: string, partNumber: number, userId: string, completed: boolean): Promise<void> {
        return updatePart(hatimId, partNumber, (part, hatim) => {
            // Allow creator or the person who claimed it to toggle completion
            if (part.claimedById !== userId && !canManageHatim(hatim, userId)) throw new HatimError('notYourPart');
            return { ...part, isCompleted: completed, completedAt: completed ? Date.now() : 0 };
        });
    },

    updatePartProgress(hatimId: string, partNumber: number, userId: string, pagesRead: number): Promise<void> {
        return updatePart(hatimId, partNumber, (part, hatim) => {
            if (part.claimedById !== userId && !canManageHatim(hatim, userId)) throw new HatimError('notYourPart');
            const completed = pagesRead >= (part.totalPages || 20);
            return { ...part, pagesRead, isCompleted: completed, completedAt: completed ? Date.now() : 0 };
        });
    },

    async syncUserName(hatimId: string, userId: string, newName: string): Promise<void> {
        let left = false;
        await updatePartsInTransaction(hatimId, hatim => {
            let changed = 0;
            left = false;
            const parts = hatim.parts.map(part => {
                if (part.claimedById === userId && part.claimedByName !== newName) {
                    if (changed === RENAME_BATCH) {
                        left = true;
                        return part;
                    }
                    changed += 1;
                    return { ...part, claimedByName: newName };
                }
                return part;
            });
            const renameCreator = hatim.creatorId === userId && hatim.creatorName !== newName;
            if (!changed && !renameCreator) return null;
            return { parts, extra: renameCreator ? { creatorName: newName } : undefined };
        }).catch(error => {
            // Deleted meanwhile: nothing to sync
            if (!(error instanceof HatimError)) throw error;
            left = false;
        });
        if (left) await HatimService.syncUserName(hatimId, userId, newName);
    },

    /** Puts a new name on every hatim the user created; parts taken in others' hatims follow when those are opened */
    async syncCreatorName(userId: string, newName: string): Promise<void> {
        const own = await getDocs(query(collection(db, HATIMS_COLLECTION), where('creatorId', '==', userId)));
        const results = await Promise.allSettled(own.docs
            .filter(item => toHatim(item.id, item.data()))
            .map(item => HatimService.syncUserName(item.id, userId, newName)));
        const failed = results.find(result => result.status === 'rejected');
        if (failed) throw failed.reason;
    },

    async updateHatim(hatimId: string, updates: { title?: string; description?: string; deadline?: number | null; isPrivate?: boolean; isLocked?: boolean }): Promise<void> {
        const docRef = doc(db, HATIMS_COLLECTION, hatimId);
        await updateDoc(docRef, updates);
    },

    async deleteHatim(hatimId: string): Promise<void> {
        const docRef = doc(db, HATIMS_COLLECTION, hatimId);
        await deleteDoc(docRef);
    }
};
