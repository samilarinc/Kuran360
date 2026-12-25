import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { collection, getDocs, query, where, orderBy, limit, startAfter, doc, updateDoc, deleteDoc } from '@/services/firestore';
import { db } from '@/services/firebase';
import { createWithQuota } from '@/services/quota';
import { getRecentLogs } from '@/services/logBuffer';
import {
    BUG_REPORT_MAX_MESSAGE_LENGTH as MAX_MESSAGE_LENGTH,
    BUG_REPORT_MAX_NAME_LENGTH as MAX_NAME_LENGTH,
    BUG_REPORT_MAX_EMAIL_LENGTH as MAX_EMAIL_LENGTH,
} from '@msarinc/ui';
import { AppSettings } from '@/types';

// The shared form's limits; the bugReports rule in firestore.rules uses the same values
const MAX_SETTINGS_LENGTH = 4000;
const MAX_LOGS_LENGTH = 16000;

const clip = (value: string, max: number) => (value.length > max ? value.slice(0, max) : value);

const BUG_REPORTS_COLLECTION = 'bugReports';
export const BUG_REPORTS_PAGE = 200;

export type BugReportStatus = 'new' | 'resolved';

export interface BugReport {
    id: string;
    message: string;
    name: string;
    email: string;
    uid: string;
    screen: string;
    platform: string;
    osVersion: string;
    deviceModel: string;
    appVersion: string;
    language: string;
    settings: string;
    logs: string;
    status: BugReportStatus;
    createdAt: number;
    // Set by the admin when resolving; the sender sees it too
    resolutionNote?: string;
    resolvedAt?: number;
}

export interface BugReportInput {
    message: string;
    name: string;
    email: string;
    uid: string | null;
    screen: string;
    language: string;
    settings: AppSettings;
}

const getDeviceModel = (): string => {
    const constants: any = Platform.constants ?? {};
    if (Platform.OS === 'android') return [constants.Brand, constants.Model].filter(Boolean).join(' ');
    if (Platform.OS === 'ios') return constants.interfaceIdiom ?? '';
    const nav: any = (globalThis as any).navigator;
    return nav?.userAgent ?? '';
};

export const submitBugReport = async (input: BugReportInput) => {
    // The prayer location says where the user lives; it doesn't help with a bug
    const settings: Partial<AppSettings> = { ...input.settings };
    delete settings.prayerLocation;

    await createWithQuota('bugReport', input.uid, doc(collection(db, BUG_REPORTS_COLLECTION)), {
        message: clip(input.message.trim(), MAX_MESSAGE_LENGTH),
        name: clip(input.name.trim(), MAX_NAME_LENGTH),
        email: clip(input.email.trim(), MAX_EMAIL_LENGTH),
        uid: input.uid ?? '',
        screen: clip(input.screen, 100),
        platform: Platform.OS,
        osVersion: clip(String(Platform.Version ?? ''), 50),
        deviceModel: clip(getDeviceModel(), 300),
        appVersion: clip(Constants.expoConfig?.version ?? '', 50),
        language: clip(input.language, 10),
        settings: clip(JSON.stringify(settings), MAX_SETTINGS_LENGTH),
        // Keep the newest lines if the buffer is over the limit
        logs: getRecentLogs().slice(-MAX_LOGS_LENGTH),
        status: 'new',
        createdAt: Date.now(),
    });
};

// Admin: a page of every report, older than `before` when given. Others: only their own (see firestore.rules). Newest first.
export const fetchBugReports = async (uid: string, all: boolean, before?: number): Promise<BugReport[]> => {
    // A user's own reports are sorted in memory: (uid, createdAt) would need a composite index
    const older = before === undefined ? [] : [startAfter(before)];
    const q = all
        ? query(collection(db, BUG_REPORTS_COLLECTION), orderBy('createdAt', 'desc'), ...older, limit(BUG_REPORTS_PAGE))
        : query(collection(db, BUG_REPORTS_COLLECTION), where('uid', '==', uid), limit(BUG_REPORTS_PAGE));
    const snapshot = await getDocs(q);
    return snapshot.docs
        .map(d => ({ id: d.id, ...d.data() } as BugReport))
        .sort((a, b) => b.createdAt - a.createdAt);
};

export const MAX_RESOLUTION_NOTE_LENGTH = 2000;

export const resolveBugReport = (id: string, note: string) =>
    updateDoc(doc(db, BUG_REPORTS_COLLECTION, id), {
        status: 'resolved',
        resolutionNote: clip(note.trim(), MAX_RESOLUTION_NOTE_LENGTH),
        resolvedAt: Date.now(),
    });

// The note stays, so resolving again starts from it
export const reopenBugReport = (id: string) =>
    updateDoc(doc(db, BUG_REPORTS_COLLECTION, id), { status: 'new' });

export const deleteBugReport = (id: string) => deleteDoc(doc(db, BUG_REPORTS_COLLECTION, id));
