let mockSnapshot: ((s: any) => void) | undefined;
const mockStopped = jest.fn();
const mockStore: Record<string, string> = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: jest.fn(async (key: string) => mockStore[key] ?? null),
    setItem: jest.fn(async (key: string, value: string) => { mockStore[key] = value; }),
}));
jest.mock('@/services/firebase', () => ({ db: {} }));
jest.mock('@/services/firestore', () => ({
    doc: jest.fn(),
    onSnapshot: jest.fn((_ref: unknown, next: (s: any) => void) => { mockSnapshot = next; return mockStopped; }),
}));

import { ADMIN_UID } from '@/constants/admin';
import { isAdminUid, roleOf, watchRole } from '@/services/roles';
import { readAnswers, splitTestItems } from '@/services/testing';

const answer = (role?: string, fromCache = false) =>
    mockSnapshot!({ exists: () => !!role, data: () => (role ? { role } : undefined), metadata: { fromCache } });
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

describe('the signed-in user\'s role', () => {
    it('follows changes, and is a plain user without one', () => {
        const stop = watchRole('ali');
        expect(roleOf('ali')).toBe('user');
        answer('tester');
        expect(roleOf('ali')).toBe('tester');
        expect(isAdminUid('ali')).toBe(false);
        answer('admin');
        expect(isAdminUid('ali')).toBe(true);
        answer('root');
        expect(roleOf('ali')).toBe('user');
        stop();
        expect(mockStopped).toHaveBeenCalled();
    });

    it('says nothing about others, and does not pass to the next account', () => {
        const stop = watchRole('ali');
        answer('admin');
        expect(roleOf('veli')).toBe('user');
        stop();
        watchRole('veli');
        expect(isAdminUid('veli')).toBe(false);
        expect(isAdminUid('ali')).toBe(false);
        watchRole(null);
        expect(isAdminUid(null)).toBe(false);
    });

    it('keeps the last role offline, until the server says it is gone', async () => {
        mockStore['role.v1'] = 'ali:tester';
        watchRole('ali');
        await settle();
        answer(undefined, true);
        expect(roleOf('ali')).toBe('tester');
        answer(undefined);
        expect(roleOf('ali')).toBe('user');
        watchRole('veli');
        await settle();
        expect(roleOf('veli')).toBe('user');
    });

    it('needs no document for the owner', () => expect(isAdminUid(ADMIN_UID)).toBe(true));
});

it('reads one test item per line, and only the known answers', () => {
    expect(splitTestItems('• Tespihi çek\n\n2. Hutbeyi dinle\n  3 ayet oku ')).toEqual(['Tespihi çek', 'Hutbeyi dinle', '3 ayet oku']);
    expect(readAnswers({ a: 'ok', b: 'problem', c: 'x', d: 1 })).toEqual({ a: 'ok', b: 'problem' });
    expect(readAnswers('x')).toEqual({});
});
