import AsyncStorage from '@react-native-async-storage/async-storage';
import { collection, deleteDoc, doc, getDocs, limit, orderBy, query, startAfter, updateDoc } from '@/services/firestore';
import { db, auth } from '@/services/firebase';
import { createWithQuota } from '@/services/quota';

/**
 * Moderation for content other users publish (public hatims, şadırvans, mosque comments), as App Store guideline 1.2 requires:
 * accepting the community rules before publishing, reporting content and blocking its author.
 * Blocks are kept on the device; reports go to Firestore for the admin.
 */

const BLOCKED_USERS_KEY = 'moderation.blockedUsers';
const RULES_ACCEPTED_KEY = 'moderation.communityRulesAccepted';
const REPORTS_COLLECTION = 'contentReports';

export type ReportType = 'hatim' | 'sadirvan' | 'mosqueComment';

/** ownerId: the creator's uid for a hatim, the author key (services/authorKeys.ts) for a şadırvan or comment */
export type ReportTarget = { type: ReportType; id: string; ownerId: string; title: string };

export type ContentReportStatus = 'new' | 'resolved';

/** A report as stored in contentReports (read by the admin only) */
export interface ContentReport {
    id: string;
    type: ReportType;
    targetId: string;
    ownerId: string;
    title: string;
    reporterId: string;
    status: ContentReportStatus;
    createdAt: number;
}

export const REPORTS_PAGE = 200;

export const getBlockedUsers = async (): Promise<string[]> => {
    try {
        const raw = await AsyncStorage.getItem(BLOCKED_USERS_KEY);
        return raw ? JSON.parse(raw) : [];
    } catch {
        return [];
    }
};

/** Blocks an author by what their content carries: a uid (hatims) or an author key (şadırvans, comments) */
export const blockUser = async (uid: string): Promise<void> => {
    const blocked = await getBlockedUsers();
    if (!blocked.includes(uid)) await AsyncStorage.setItem(BLOCKED_USERS_KEY, JSON.stringify([...blocked, uid]));
};

export const reportContent = (target: ReportTarget): Promise<unknown> =>
    // Limits match the contentReports rule in firestore.rules
    createWithQuota('contentReport', auth.currentUser?.uid, doc(collection(db, REPORTS_COLLECTION)), {
        type: target.type,
        targetId: target.id,
        ownerId: target.ownerId,
        title: target.title.slice(0, 200),
        reporterId: auth.currentUser?.uid ?? '',
        status: 'new',
        createdAt: Date.now(),
    });

export const hasAcceptedCommunityRules = async (): Promise<boolean> =>
    (await AsyncStorage.getItem(RULES_ACCEPTED_KEY).catch(() => null)) === '1';

export const acceptCommunityRules = () => AsyncStorage.setItem(RULES_ACCEPTED_KEY, '1');

/** A page of reports, newest first, older than `before` when given; firestore.rules lets only the admin read them */
export const fetchContentReports = async (before?: number): Promise<ContentReport[]> => {
    const older = before === undefined ? [] : [startAfter(before)];
    const snapshot = await getDocs(query(collection(db, REPORTS_COLLECTION), orderBy('createdAt', 'desc'), ...older, limit(REPORTS_PAGE)));
    return snapshot.docs.map(item => ({ id: item.id, ...(item.data() as Omit<ContentReport, 'id'>) }));
};

export const setContentReportStatus = (id: string, status: ContentReportStatus) =>
    updateDoc(doc(db, REPORTS_COLLECTION, id), { status });

export const deleteContentReport = (id: string) => deleteDoc(doc(db, REPORTS_COLLECTION, id));
