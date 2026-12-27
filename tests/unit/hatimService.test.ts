import { ADMIN_UID } from '@/constants/admin';

jest.mock('@/services/firebase', () => ({ db: {} }));
jest.mock('@/services/firestore', () => require('./stubs/memoryFirestore'));
// HatimService imports the firebase file by a relative path
jest.mock('../../src/services/firebase', () => ({ db: {} }));

const load = () => ({
    ...require('@/services/HatimService') as typeof import('@/services/HatimService'),
    fs: require('./stubs/memoryFirestore') as typeof import('./stubs/memoryFirestore'),
});

const make = async (app = load()) => {
    const id = await app.HatimService.createHatim('Title', 'About', 'owner', 'Owner');
    const stored = () => app.fs.read(`hatims/${id}`);
    const part = (number: number) => stored().parts[number - 1];
    return { ...app, id, stored, part };
};

beforeEach(() => jest.resetModules());

describe('making and reading hatims', () => {
    it('has 30 free parts that add up to the mushaf', async () => {
        const { stored } = await make();
        expect(stored().parts).toHaveLength(30);
        expect(stored().parts.reduce((sum: number, p: any) => sum + p.totalPages, 0)).toBe(604);
        expect(stored().parts.every((p: any) => !p.claimedById && !p.pagesRead)).toBe(true);
    });

    it('stops at ten hatims a day', async () => {
        const app = load();
        for (let i = 0; i < 10; i++) await app.HatimService.createHatim('T', '', 'owner', 'Owner');
        await expect(app.HatimService.createHatim('T', '', 'owner', 'Owner')).rejects.toThrow('limit');
        expect((await app.HatimService.getHatims(ADMIN_UID))).toHaveLength(10);
    });

    it('lists public ones and the user\'s own, newest first; the admin sees all', async () => {
        const app = load();
        const { stored } = await make(app);
        const put = (id: string, fields: object) => app.fs.seed(`hatims/${id}`, { ...stored(), ...fields });
        put('mine', { creatorId: 'me', isPrivate: true, createdAt: 3 });
        put('secret', { creatorId: 'other', isPrivate: true, createdAt: 2 });
        put('public', { creatorId: 'other', createdAt: 1 });
        const ids = async (uid?: string) => (await app.HatimService.getHatims(uid)).map(h => h.id);
        expect(await ids('me')).toEqual([expect.stringMatching(/^auto/), 'mine', 'public']);
        expect(await ids()).not.toContain('mine');
        expect(await ids(ADMIN_UID)).toEqual(expect.arrayContaining(['mine', 'secret', 'public']));
    });

    it('leaves out broken documents and fills in missing text', async () => {
        const app = load();
        const { stored } = await make(app);
        const untitled = stored();
        delete untitled.title;
        app.fs.seed('hatims/untitled', untitled);
        app.fs.seed('hatims/short', { ...stored(), parts: stored().parts.slice(1) });
        expect((await app.HatimService.getHatimById('untitled'))!.title).toBe('');
        expect(await app.HatimService.getHatimById('short')).toBeNull();
        expect(await app.HatimService.getHatimById('nothing')).toBeNull();
        expect((await app.HatimService.getHatims()).map(h => h.id)).not.toContain('short');
    });

    it('can be edited and deleted', async () => {
        const { HatimService, id, stored } = await make();
        await HatimService.updateHatim(id, { title: 'New' });
        expect(stored()).toMatchObject({ title: 'New', description: 'About' });
        await HatimService.deleteHatim(id);
        expect(await HatimService.getHatimById(id)).toBeNull();
    });
});

describe('parts', () => {
    it('taken by two people at once both stay taken', async () => {
        const { HatimService, id, part } = await make();
        await HatimService.claimPart(id, 1, 'a', 'A');
        await HatimService.claimPart(id, 2, 'b', 'B');
        expect([part(1).claimedById, part(2).claimedById]).toEqual(['a', 'b']);
    });

    it('cannot be taken over, or changed by someone else', async () => {
        const { HatimService, id, part } = await make();
        await HatimService.claimPart(id, 1, 'a', 'A');
        await HatimService.updatePartProgress(id, 1, 'a', 5);
        await expect(HatimService.claimPart(id, 1, 'b', 'B')).rejects.toThrow('hatimErrors.alreadyClaimed');
        await expect(HatimService.unclaimPart(id, 1, 'b')).rejects.toThrow('hatimErrors.notYourPart');
        await expect(HatimService.togglePartCompletion(id, 1, 'b', true)).rejects.toThrow('hatimErrors.notYourPart');
        await expect(HatimService.updatePartProgress(id, 1, 'b', 0)).rejects.toThrow('hatimErrors.notYourPart');
        expect(part(1)).toMatchObject({ claimedById: 'a', pagesRead: 5, isCompleted: false });
        // Taking one's own part again keeps what was read
        await HatimService.claimPart(id, 1, 'a', 'A');
        expect(part(1).pagesRead).toBe(5);
    });

    it('are done when the last page is read, and can be given back', async () => {
        const { HatimService, id, part, stored } = await make();
        await HatimService.claimPart(id, 1, 'a', 'A');
        await HatimService.updatePartProgress(id, 1, 'a', 21);
        expect(part(1).isCompleted).toBe(true);
        await HatimService.togglePartCompletion(id, 1, 'owner', false);
        expect(part(1)).toMatchObject({ isCompleted: false, completedAt: 0, pagesRead: 21 });
        await HatimService.unclaimPart(id, 1, 'a');
        expect(part(1)).toMatchObject({ claimedById: null, claimedByName: null, pagesRead: 0 });
        expect(stored().isCompleted).toBe(false);
    });

    it('a free part with pages left on it starts over', async () => {
        const app = await make();
        const data = app.stored();
        data.parts[0] = { ...data.parts[0], pagesRead: 9, isCompleted: true };
        app.fs.seed(`hatims/${app.id}`, data);
        await app.HatimService.claimPart(app.id, 1, 'a', 'A');
        expect(app.part(1)).toMatchObject({ pagesRead: 0, isCompleted: false });
    });

    it('complete the hatim with the last one', async () => {
        const app = await make();
        const data = app.stored();
        data.parts.forEach((p: any, i: number) => { if (i) p.isCompleted = true; });
        app.fs.seed(`hatims/${app.id}`, data);
        await app.HatimService.claimPart(app.id, 1, 'a', 'A');
        expect(app.stored().isCompleted).toBe(false);
        await app.HatimService.togglePartCompletion(app.id, 1, 'a', true);
        expect(app.stored().isCompleted).toBe(true);
    });

    it('are not changed in a locked or deleted hatim, or offline', async () => {
        const { HatimService, id, part, fs } = await make();
        await expect(HatimService.claimPart('nothing', 1, 'a', 'A')).rejects.toThrow('hatimErrors.notFound');
        fs.control.offline = true;
        await expect(HatimService.claimPart(id, 1, 'a', 'A')).rejects.toThrow('offline');
        fs.control.offline = false;
        await HatimService.updateHatim(id, { isLocked: true });
        await expect(HatimService.claimPart(id, 1, 'a', 'A')).rejects.toThrow('hatimErrors.locked');
        expect(part(1).claimedById).toBeNull();
    });
});

describe('a new user name', () => {
    it('reaches all their parts in steps of eight, and nobody else\'s', async () => {
        const { HatimService, id, part, stored, fs } = await make();
        for (let number = 1; number <= 10; number++) await HatimService.claimPart(id, number, 'owner', 'Owner');
        await HatimService.claimPart(id, 11, 'a', 'A');
        const before = fs.writes.length;
        await HatimService.syncUserName(id, 'owner', 'Renamed');
        expect(stored().creatorName).toBe('Renamed');
        expect([1, 8, 9, 10].map(n => part(n).claimedByName)).toEqual(['Renamed', 'Renamed', 'Renamed', 'Renamed']);
        expect(part(11).claimedByName).toBe('A');
        expect(fs.writes).toHaveLength(before + 2);
        await HatimService.syncUserName(id, 'owner', 'Renamed');
        expect(fs.writes).toHaveLength(before + 2);
    });

    it('renames every hatim the user created and no one else\'s', async () => {
        const { HatimService, id, stored } = await make();
        const second = await HatimService.createHatim('Second', '', 'owner', 'Owner');
        const other = await HatimService.createHatim('Other', '', 'a', 'A');
        await HatimService.claimPart(other, 1, 'owner', 'Owner');
        await HatimService.syncCreatorName('owner', 'Renamed');
        expect(stored().creatorName).toBe('Renamed');
        expect((await HatimService.getHatimById(id))?.creatorName).toBe('Renamed');
        expect((await HatimService.getHatimById(second))?.creatorName).toBe('Renamed');
        expect((await HatimService.getHatimById(other))?.creatorName).toBe('A');
        expect((await HatimService.getHatimById(other))?.parts[0].claimedByName).toBe('Owner');
    });

    it('is no error for a hatim deleted meanwhile, but is one offline', async () => {
        const { HatimService, id, fs } = await make();
        await expect(HatimService.syncUserName('nothing', 'owner', 'X')).resolves.toBeUndefined();
        fs.control.offline = true;
        await expect(HatimService.syncUserName(id, 'owner', 'X')).rejects.toThrow('offline');
    });
});
