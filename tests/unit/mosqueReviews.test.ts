import type { MosqueRating } from '@/utils/mosqueReviewStats';

jest.mock('@/services/firebase', () => ({ db: {} }));
jest.mock('@/services/firestore', () => require('./stubs/memoryFirestore'));

const load = () => ({
    ...require('@/services/mosqueReviews') as typeof import('@/services/mosqueReviews'),
    fs: require('./stubs/memoryFirestore') as typeof import('./stubs/memoryFirestore'),
});

const rating = (stars: number): MosqueRating => ({
    khutbah: stars, sermon: 0, recitation: 0, cleanliness: stars, women: true, wudu: null, parking: null, accessible: null,
});
const start = new Date(2026, 11, 1, 12).getTime();
const seconds = (n: number) => jest.setSystemTime(start + n * 1000);
const MOSQUE = 'mosqueReviews/node-1';
const comments = (fs: ReturnType<typeof load>['fs']) =>
    [...fs.docs.keys()].filter(path => path.startsWith(`${MOSQUE}/comments/`)).map(path => fs.docs.get(path)!.text);

beforeEach(() => {
    jest.useFakeTimers({ now: start, doNotFake: ['setImmediate', 'queueMicrotask', 'nextTick'] });
    jest.resetModules();
    jest.restoreAllMocks();
});
afterEach(() => jest.useRealTimers());

describe('saving a review', () => {
    it('stores the rating, the sums and a trimmed comment with no name on it', async () => {
        const { saveMosqueReview, fetchMyMosqueReview, fetchMosqueStatsOne, fetchMosqueComments, fs } = load();
        await saveMosqueReview('node-1', 'a', rating(4), '  nice\n\n\n\nplace  ');
        expect(await fetchMosqueStatsOne('node-1')).toMatchObject({ count: 1, khutbahSum: 4, sermonCount: 0, womenYes: 1 });
        expect(await fetchMyMosqueReview('node-1', 'a')).toMatchObject({ rating: rating(4), comment: 'nice\n\nplace' });
        const [comment] = await fetchMosqueComments('node-1');
        expect(comment).toMatchObject({ text: 'nice\n\nplace', authorKey: fs.read('authorKeys/a').mosque, updatedAt: start });
        expect(fs.read(`${MOSQUE}/comments/${comment.id}`)).not.toHaveProperty('uid');
    });

    it('changes the previous one instead of adding to it, the comment included', async () => {
        const { saveMosqueReview, fetchMyMosqueReview, fetchMosqueStatsOne, fs } = load();
        await saveMosqueReview('node-1', 'a', rating(4), 'first');
        const { commentId } = (await fetchMyMosqueReview('node-1', 'a'))!;
        seconds(20);
        await saveMosqueReview('node-1', 'a', rating(2), 'second');
        expect(await fetchMosqueStatsOne('node-1')).toMatchObject({ count: 1, khutbahSum: 2 });
        expect(comments(fs)).toEqual(['second']);
        expect((await fetchMyMosqueReview('node-1', 'a'))!.commentId).toBe(commentId);
        seconds(40);
        await saveMosqueReview('node-1', 'a', rating(2), '   ');
        expect(comments(fs)).toEqual([]);
        expect(await fetchMyMosqueReview('node-1', 'a')).toMatchObject({ comment: '', commentId: null });
    });

    it('leaves an unchanged comment as it was', async () => {
        const { saveMosqueReview, fetchMosqueComments } = load();
        await saveMosqueReview('node-1', 'a', rating(4), 'same');
        seconds(20);
        await saveMosqueReview('node-1', 'a', rating(5), 'same');
        expect((await fetchMosqueComments('node-1'))[0].updatedAt).toBe(start);
    });

    it('makes a new comment when the old one was removed', async () => {
        const { saveMosqueReview, fetchMyMosqueReview, deleteMosqueComment, fs } = load();
        await saveMosqueReview('node-1', 'a', rating(4), 'first');
        const old = (await fetchMyMosqueReview('node-1', 'a'))!.commentId!;
        await deleteMosqueComment('node-1', old);
        expect(await fetchMyMosqueReview('node-1', 'a')).toMatchObject({ comment: '', commentId: null });
        seconds(20);
        await saveMosqueReview('node-1', 'a', rating(4), 'again');
        expect((await fetchMyMosqueReview('node-1', 'a'))!.commentId).not.toBe(old);
        expect(comments(fs)).toEqual(['again']);
    });

    it('waits between saves and stops at thirty a day, writing nothing then', async () => {
        const { saveMosqueReview, fs } = load();
        await saveMosqueReview('node-1', 'a', rating(4), '');
        await expect(saveMosqueReview('node-1', 'a', rating(1), 'x')).rejects.toThrow('too-soon');
        for (let i = 1; i < 30; i++) {
            seconds(i * 20);
            await saveMosqueReview('node-1', 'a', rating(4), '');
        }
        seconds(3600);
        await expect(saveMosqueReview('node-1', 'a', rating(1), 'x')).rejects.toThrow('limit');
        expect(fs.read(MOSQUE).stats.khutbahSum).toBe(4);
        seconds(25 * 3600);
        await expect(saveMosqueReview('node-1', 'a', rating(1), '')).resolves.toBeUndefined();
    });

    it('fails offline without writing', async () => {
        const { saveMosqueReview, fs } = load();
        fs.control.offline = true;
        await expect(saveMosqueReview('node-1', 'a', rating(4), '')).rejects.toThrow('offline');
        expect(fs.writes).toEqual([]);
    });
});

describe('reading reviews', () => {
    it('gives the sums of the rated mosques among many', async () => {
        const { fetchMosqueStats, fetchMosqueStatsOne, fetchMyMosqueReview, fs } = load();
        const ids = Array.from({ length: 65 }, (_, i) => `node-${i}`);
        for (const id of ['node-0', 'node-40', 'node-64']) fs.seed(`mosqueReviews/${id}`, { stats: { count: 2 } });
        const found = await fetchMosqueStats([...ids, 'node-0']);
        expect(Object.keys(found).sort()).toEqual(['node-0', 'node-40', 'node-64']);
        expect(found['node-40']).toMatchObject({ count: 2, khutbahSum: 0 });
        expect(await fetchMosqueStats([])).toEqual({});
        expect(await fetchMosqueStatsOne('node-1')).toBeNull();
        expect(await fetchMyMosqueReview('node-1', 'a')).toBeNull();
    });
});

describe('deleting the account', () => {
    it('takes back that person\'s ratings and comments only', async () => {
        const { saveMosqueReview, deleteMyMosqueReviews, fs } = load();
        await saveMosqueReview('node-1', 'a', rating(5), 'mine');
        await saveMosqueReview('node-1', 'b', rating(2), 'theirs');
        await deleteMyMosqueReviews('a');
        expect(fs.read(MOSQUE).stats).toMatchObject({ count: 1, khutbahSum: 2 });
        expect(comments(fs)).toEqual(['theirs']);
        expect(fs.docs.has(`${MOSQUE}/ratings/a`)).toBe(false);
        expect(fs.docs.has(`${MOSQUE}/ratings/b`)).toBe(true);
    });

    it('goes on past a mosque it cannot update', async () => {
        const logged = jest.spyOn(console, 'error').mockImplementation(() => { });
        const { saveMosqueReview, deleteMyMosqueReviews, fs } = load();
        await saveMosqueReview('node-1', 'a', rating(5), '');
        fs.control.fail = op => (op === 'update' ? new Error('refused') : undefined);
        await expect(deleteMyMosqueReviews('a')).resolves.toBeUndefined();
        expect(logged).toHaveBeenCalled();
        expect(fs.docs.has(`${MOSQUE}/ratings/a`)).toBe(true);
    });

    it('report ids name the mosque and the comment', () => {
        const { commentReportId, parseCommentReportId } = load();
        expect(parseCommentReportId(commentReportId('node-1', 'c'))).toEqual({ mosqueId: 'node-1', commentId: 'c' });
        for (const bad of ['node-1', 'a/b/c', '/c', 'a/']) expect(parseCommentReportId(bad)).toBeNull();
    });
});
