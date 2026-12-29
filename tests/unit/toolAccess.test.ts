let mockSnapshot: ((s: any) => void) | undefined;
const mockStore: Record<string, string> = {};
const mockSetDoc = jest.fn(async (..._args: unknown[]) => undefined);
jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: jest.fn(async (key: string) => mockStore[key] ?? null),
    setItem: jest.fn(async (key: string, value: string) => { mockStore[key] = value; }),
}));
jest.mock('react-native', () => ({ Platform: { OS: 'web' } }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('../../modules/quran-speech', () => ({ QuranSpeech: null }));
jest.mock('@/services/firebase', () => ({ db: {} }));
jest.mock('@/services/firestore', () => ({
    doc: jest.fn(),
    setDoc: (...args: unknown[]) => mockSetDoc(...args),
    onSnapshot: jest.fn((_ref: unknown, next: (s: any) => void) => { mockSnapshot = next; return jest.fn(); }),
}));

import { MENU_TOOLS, duaToolId, passageToolId } from '@/data/menuTools';
import { DUAS } from '@/data/duas';
import { keepHiddenPins, movePinned } from '@/services/menuShortcuts';
import { getTestingTools, isInTesting, parentTool, setToolTesting, watchTestingTools } from '@/services/toolAccess';

const answer = (testing?: unknown, fromCache = false) =>
    mockSnapshot!({ exists: () => testing !== undefined, data: () => (testing === undefined ? undefined : { testing }), metadata: { fromCache } });
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

describe('tools kept for testers', () => {
    it('hides only the mosque ratings until the owner chooses, then follows the choice', () => {
        const stop = watchTestingTools();
        expect([...getTestingTools()]).toEqual(['mosque-reviews']);
        answer(['siyer', 5]);
        expect([...getTestingTools()]).toEqual(['siyer']);
        answer([]);
        expect(getTestingTools().size).toBe(0);
        answer(undefined);
        expect([...getTestingTools()]).toEqual(['mosque-reviews']);
        stop();
    });

    it('keeps the last choice offline', async () => {
        mockStore['toolAccess.v1'] = '["zakat"]';
        watchTestingTools();
        await settle();
        answer(undefined, true);
        expect([...getTestingTools()]).toEqual(['zakat']);
    });

    it('saves one tool\'s change with the rest unchanged', async () => {
        watchTestingTools();
        answer(['siyer', 'zakat']);
        await setToolTesting('siyer', false);
        expect(mockSetDoc.mock.calls.at(-1)![1]).toMatchObject({ testing: ['zakat'] });
        await setToolTesting('talks', true);
        expect(mockSetDoc.mock.calls.at(-1)![1]).toMatchObject({ testing: ['siyer', 'zakat', 'talks'] });
    });

    it('takes the parts of a tool along', () => {
        expect(isInTesting(new Set(['umrah']), 'umrah-guide')).toBe(true);
        expect(isInTesting(new Set(['umrah-guide']), 'umrah')).toBe(false);
        expect(isInTesting(new Set(['search']), 'topic-search')).toBe(true);
        expect(isInTesting(new Set(['duas']), duaToolId(DUAS[0].id))).toBe(true);
        expect(isInTesting(new Set(['my-verses']), passageToolId({ surah: 2, from: 285, to: 286 }))).toBe(true);
        for (const id of Object.keys(MENU_TOOLS)) {
            const parent = parentTool(id);
            if (parent) expect(MENU_TOOLS[parent]).toBeDefined();
        }
    });

    it('keeps hidden pins in place while the shown ones move', () => {
        const hidden = (id: string) => id === 'x';
        expect(keepHiddenPins(['a', 'x', 'b', 'c'], movePinned(['a', 'b', 'c'], 'b', -1), hidden)).toEqual(['b', 'x', 'a', 'c']);
    });
});
