export { };

const mockStore = new Map<string, string>();
const mockAuth: { currentUser: { uid: string } | null } = { currentUser: null };

jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: async (key: string) => mockStore.get(key) ?? null,
    setItem: async (key: string, value: string) => { mockStore.set(key, value); },
}));
jest.mock('@/services/firebase', () => ({ db: {}, auth: mockAuth }));
jest.mock('@/services/firestore', () => require('./stubs/memoryFirestore'));

const load = () => ({
    ...require('@/services/moderation') as typeof import('@/services/moderation'),
    fs: require('./stubs/memoryFirestore') as typeof import('./stubs/memoryFirestore'),
});

const target = { type: 'hatim', id: 'h1', ownerId: 'o1', title: 'x'.repeat(300) } as const;

beforeEach(() => {
    jest.resetModules();
    mockStore.clear();
    mockAuth.currentUser = null;
});

describe('blocking and the community rules', () => {
    it('keeps every blocked author, once', async () => {
        const { blockUser, getBlockedUsers } = load();
        await blockUser('a');
        await blockUser('b');
        await blockUser('a');
        expect(await getBlockedUsers()).toEqual(['a', 'b']);
    });

    it('treats an unreadable block list as empty', async () => {
        mockStore.set('moderation.blockedUsers', '{broken');
        expect(await load().getBlockedUsers()).toEqual([]);
    });

    it('remembers that the rules were accepted', async () => {
        const { hasAcceptedCommunityRules, acceptCommunityRules } = load();
        expect(await hasAcceptedCommunityRules()).toBe(false);
        await acceptCommunityRules();
        expect(await hasAcceptedCommunityRules()).toBe(true);
    });
});

describe('reports', () => {
    it('are stored with the reporter and a cut title, signed in or not', async () => {
        const { reportContent, fetchContentReports } = load();
        await reportContent(target);
        mockAuth.currentUser = { uid: 'r1' };
        await reportContent(target);
        const reports = await fetchContentReports();
        expect(reports.map(r => r.reporterId).sort()).toEqual(['', 'r1']);
        expect(reports[0]).toMatchObject({ type: 'hatim', targetId: 'h1', ownerId: 'o1', status: 'new' });
        expect(reports[0].title).toHaveLength(200);
    });

    it('stop at the daily limit', async () => {
        const { reportContent, fetchContentReports } = load();
        mockAuth.currentUser = { uid: 'r1' };
        for (let i = 0; i < 30; i++) await reportContent(target);
        await expect(reportContent(target)).rejects.toThrow('limit');
        expect(await fetchContentReports()).toHaveLength(30);
    });

    it('can be paged, resolved and removed by the admin', async () => {
        const { fetchContentReports, setContentReportStatus, deleteContentReport, REPORTS_PAGE, fs } = load();
        for (let i = 1; i <= REPORTS_PAGE + 1; i++) fs.seed(`contentReports/c${i}`, { createdAt: i, status: 'new' });
        const first = await fetchContentReports();
        expect(first).toHaveLength(REPORTS_PAGE);
        expect((await fetchContentReports(first[first.length - 1].createdAt)).map(r => r.id)).toEqual(['c1']);
        await setContentReportStatus('c1', 'resolved');
        expect(fs.read('contentReports/c1').status).toBe('resolved');
        await deleteContentReport('c1');
        expect(fs.docs.has('contentReports/c1')).toBe(false);
    });
});
