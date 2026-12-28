import { desktopDownloads } from '@/utils/desktopApp';

jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

const ids = (userAgent: string) => desktopDownloads(userAgent).map(download => download.id);
const CHROME = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36';

test('each computer is offered its own installers', () => {
    expect(ids(`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME}`)).toEqual(['windows']);
    expect(ids(`Mozilla/5.0 (X11; Linux x86_64) ${CHROME}`)).toEqual(['deb', 'appImage']);
});

test('phones, Macs and the desktop app itself are offered none', () => {
    expect(ids(`Mozilla/5.0 (Linux; Android 10; K) ${CHROME} Mobile`)).toEqual([]);
    expect(ids(`Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${CHROME}`)).toEqual([]);
    expect(ids(`Mozilla/5.0 (X11; Linux x86_64) Kuran360/1.0.0 Chrome/156.0.0.0 Electron/45.8.2 Safari/537.36`)).toEqual([]);
});
