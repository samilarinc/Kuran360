import { offersDesktopApp } from '@/utils/desktopApp';

jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

const CHROME = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36';

test('the site and the Android app offer the desktop app', () => {
    expect(offersDesktopApp('web', `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME}`)).toBe(true);
    expect(offersDesktopApp('web', `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${CHROME}`)).toBe(true);
    expect(offersDesktopApp('android', '')).toBe(true);
});

test('the iOS app and the desktop app itself do not', () => {
    expect(offersDesktopApp('ios', '')).toBe(false);
    expect(offersDesktopApp('web', 'Mozilla/5.0 (X11; Linux x86_64) Kuran360/1.0.0 Chrome/156.0.0.0 Electron/45.8.2 Safari/537.36')).toBe(false);
});
