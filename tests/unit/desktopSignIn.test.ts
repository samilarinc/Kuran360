import { parseDesktopRequest } from '@/services/desktopSignIn';

jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
jest.mock('@/services/firebase', () => ({ auth: {} }));
jest.mock('firebase/app', () => ({}));
jest.mock('firebase/auth', () => ({}));

const STATE = 'ab'.repeat(32);

test('reads the port and the one-time code of the waiting app', () => {
    expect(parseDesktopRequest(`#port=40123&state=${STATE}`)).toEqual({ port: 40123, state: STATE });
});

test('refuses anything that could send the tokens elsewhere or without a code', () => {
    for (const hash of ['', '#tamam', `#port=40123`, `#port=80&state=${STATE}`, `#port=1@evil.example&state=${STATE}`, `#port=40123&state=x`]) {
        expect(parseDesktopRequest(hash)).toBeNull();
    }
});
