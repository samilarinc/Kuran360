const mockStore: Record<string, string> = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: async (key: string) => mockStore[key] ?? null,
    setItem: async (key: string, value: string) => { mockStore[key] = value; },
    removeItem: async (key: string) => { delete mockStore[key]; },
}));
jest.mock('expo-crypto', () => {
    const { createHash, randomBytes } = require('crypto');
    return {
        CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
        digestStringAsync: async (_: string, text: string) => createHash('sha256').update(text).digest('hex'),
        getRandomBytesAsync: jest.fn(async (count: number) => new Uint8Array(randomBytes(count))),
    };
});
jest.mock('@/services/firebase', () => ({ db: {} }));
jest.mock('@/services/firestore', () => require('./stubs/memoryFirestore'));

import { createHash } from 'crypto';
import { getRandomBytesAsync } from 'expo-crypto';
import { deleteMcpLink, deleteMcpLinkWithAccount, fetchMcpLink, renewMcpLink } from '@/services/mcpLink';
import { control, docs, seed } from './stubs/memoryFirestore';

const ids = () => [...docs.keys()].filter(path => path.startsWith('mcpLinks/')).map(path => path.slice('mcpLinks/'.length));
const forgetDevice = () => { delete mockStore['mcpLink.v1']; };

beforeEach(() => {
    docs.clear();
    forgetDevice();
    control.offline = false;
    control.fail = () => undefined;
});

it('makes a link of 192 random bits, and stores only its hash', async () => {
    expect(await fetchMcpLink('ali')).toBeNull();
    const { url } = await renewMcpLink('ali');
    expect(url).toMatch(/^https:\/\/kuran360\.com\/mcp\/[0-9a-f]{48}$/);
    const secret = url!.slice(-48);
    expect(ids()).toEqual([createHash('sha256').update(secret).digest('hex')]);
    expect(docs.get(`mcpLinks/${ids()[0]}`)).toEqual({ uid: 'ali', createdAt: expect.anything() });
    expect(JSON.stringify([...docs])).not.toContain(secret);
    expect(await fetchMcpLink('ali')).toEqual({ url });
});

it('pads small bytes, and hashes as the server does (TestHash in server/mcp)', async () => {
    jest.mocked(getRandomBytesAsync).mockResolvedValueOnce(
        Uint8Array.from(Array.from({ length: 24 }, (_, i) => [0x01, 0x23, 0x45, 0x67, 0x89, 0xab, 0xcd, 0xef][i % 8])));
    const { url } = await renewMcpLink('ali');
    expect(url).toBe(`https://kuran360.com/mcp/${'0123456789abcdef'.repeat(3)}`);
    expect(ids()).toEqual(['34c26e154bab5ff544f29f8747a691d0fedd3b8a51655f27d0f585b1b2753970']);
});

it('replaces every link of the person, and nobody else\'s', async () => {
    seed('mcpLinks/old', { uid: 'ali' });
    seed('mcpLinks/older', { uid: 'ali' });
    seed('mcpLinks/other', { uid: 'veli' });
    const first = await renewMcpLink('ali');
    const second = await renewMcpLink('ali');
    expect(second.url).not.toBe(first.url);
    expect(ids()).toHaveLength(2);
    expect(ids()).toContain('other');
    expect(await fetchMcpLink('ali')).toEqual(second);
});

it('knows of a link made on another device, but not its address', async () => {
    await renewMcpLink('ali');
    forgetDevice();
    expect(await fetchMcpLink('ali')).toEqual({ url: null });
    // Renewed there: what this device kept is no longer the link
    const here = await renewMcpLink('ali');
    const kept = { ...mockStore };
    await renewMcpLink('ali');
    Object.assign(mockStore, kept);
    expect(here.url).toContain(kept['mcpLink.v1']);
    expect(await fetchMcpLink('ali')).toEqual({ url: null });
    // Nor is another account's
    seed('mcpLinks/x', { uid: 'veli' });
    expect(await fetchMcpLink('veli')).toEqual({ url: null });
});

it('deletes the person\'s links', async () => {
    seed('mcpLinks/old', { uid: 'ali' });
    seed('mcpLinks/other', { uid: 'veli' });
    await renewMcpLink('ali');
    await deleteMcpLink('ali');
    expect(ids()).toEqual(['other']);
    expect(mockStore).toEqual({});
    expect(await fetchMcpLink('ali')).toBeNull();
});

it('keeps the old link when a new one is refused', async () => {
    const before = await renewMcpLink('ali');
    control.fail = op => (op === 'set' ? new Error('permission-denied') : undefined);
    await expect(renewMcpLink('ali')).rejects.toThrow('permission-denied');
    expect(await fetchMcpLink('ali')).toEqual(before);
    control.fail = () => undefined;
    control.offline = true;
    await expect(fetchMcpLink('ali')).rejects.toThrow('offline');
});

describe('a renewal that is cut short', () => {
    const written = () => mockStore['mcpLink.v1'].split(' ');

    it('before the commit leaves the old link', async () => {
        const before = await renewMcpLink('ali');
        control.fail = op => (op === 'set' ? new Error('crash') : undefined);
        for (let i = 0; i < 3; i++) await expect(renewMcpLink('ali')).rejects.toThrow('crash');
        expect(written()).toHaveLength(2);
        control.fail = () => undefined;
        expect(await fetchMcpLink('ali')).toEqual(before);
        await renewMcpLink('ali');
        expect(written()).toHaveLength(1);
    });

    it('after the commit leaves the new one', async () => {
        const before = await renewMcpLink('ali');
        // As the device holds it when the app dies right after the commit
        let atCommit = '';
        control.fail = op => { if (op === 'set') atCommit = mockStore['mcpLink.v1']; return undefined; };
        const after = await renewMcpLink('ali');
        mockStore['mcpLink.v1'] = atCommit;
        expect(atCommit).toContain(before.url!.slice(-48));
        expect(await fetchMcpLink('ali')).toEqual(after);
    });
});

it('clears both links two devices made at the same moment, at the next renewal or deletion', async () => {
    const twoAtOnce = async () => {
        // Both list the links before either commits
        await Promise.all([renewMcpLink('ali'), renewMcpLink('ali')]);
        expect(ids()).toHaveLength(2);
    };
    await twoAtOnce();
    const { url } = await renewMcpLink('ali');
    expect(ids()).toEqual([createHash('sha256').update(url!.slice(-48)).digest('hex')]);
    await deleteMcpLink('ali');
    await twoAtOnce();
    await deleteMcpLink('ali');
    expect(ids()).toEqual([]);
});

describe('deleting the account', () => {
    const refuse = (op: string, code: string) => {
        control.fail = tried => (tried === op ? Object.assign(new Error(code), { code }) : undefined);
    };
    beforeEach(() => { jest.spyOn(console, 'warn').mockImplementation(() => { }); });

    it('goes on where Firestore has no rules for links yet', async () => {
        refuse('read', 'permission-denied');
        await deleteMcpLinkWithAccount('ali');
        await expect(deleteMcpLink('ali')).rejects.toThrow('permission-denied');
    });

    it('stops when a link can\'t be removed, or it is not known whether there is one', async () => {
        await renewMcpLink('ali');
        refuse('delete', 'permission-denied');
        await expect(deleteMcpLinkWithAccount('ali')).rejects.toThrow('permission-denied');
        refuse('read', 'unavailable');
        await expect(deleteMcpLinkWithAccount('ali')).rejects.toThrow('unavailable');
        control.fail = () => undefined;
        await deleteMcpLinkWithAccount('ali');
        expect(ids()).toEqual([]);
    });
});
