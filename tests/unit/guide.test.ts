import fs from 'fs';
import path from 'path';
import { closeGuide, finishGuide, GUIDES, guideOfScreen, openGuide } from '@/services/guide';
import en from '@/locales/en.json';
import tr from '@/locales/tr.json';

jest.mock('@react-native-async-storage/async-storage', () => ({
    __esModule: true,
    default: { getItem: jest.fn(async () => null), setItem: jest.fn(async () => undefined) },
}));

const SRC = path.join(__dirname, '../../src');
const sources = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return sources(file);
    return file.endsWith('.tsx') ? [fs.readFileSync(file, 'utf8')] : [];
});

const WITHOUT_TOUR = ['Welcome', 'DesktopSignIn'];

test('every screen has a tour', () => {
    const screens = fs.readdirSync(path.join(SRC, 'screens')).filter(file => file.endsWith('Screen.tsx')).map(file => file.replace('Screen.tsx', ''));
    expect(screens.filter(screen => !WITHOUT_TOUR.includes(screen) && !guideOfScreen(screen))).toEqual([]);
});

test('every tour and stop has its texts in both languages, and every stop is on a screen', () => {
    const code = sources(SRC).join('\n');
    for (const locale of [tr, en]) {
        const { intro, stops } = locale.guide as { intro: Record<string, { title: string; text: string }>; stops: Record<string, { title: string; text: string }> };
        for (const [id, targets] of Object.entries(GUIDES)) {
            expect([id, !!intro[id]?.title, !!intro[id]?.text]).toEqual([id, true, true]);
            for (const target of targets) expect([target, !!stops[target]?.title, !!stops[target]?.text]).toEqual([target, true, true]);
        }
    }
    const missing = Object.values(GUIDES).flat().filter(target => !code.includes(`guideTarget('${target}')`));
    expect(missing).toEqual([]);
});

test('only the tours that start by themselves are remembered as seen', () => {
    const storage = jest.requireMock('@react-native-async-storage/async-storage').default;
    openGuide('Zakat');
    finishGuide('Zakat');
    expect(storage.setItem).not.toHaveBeenCalled();
    finishGuide('menu');
    expect(storage.setItem).toHaveBeenCalledWith('guide.v1', '["menu"]');
    closeGuide('menu');
});
