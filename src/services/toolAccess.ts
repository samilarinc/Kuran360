/**
 * Menu tools the owner keeps for testers, in config/menuTools: they leave the menus and shortcuts and are listed on the
 * testers' page. Only hides them: an address still opens the page. Followed live, so a change reaches open apps.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MENU_TOOLS, MenuToolId, parsePassageToolId } from '@/data/menuTools';
import { doc, onSnapshot, setDoc } from '@/services/firestore';
import { db } from '@/services/firebase';

const CACHE_KEY = 'toolAccess.v1';
/** In testing until the owner opens them; a new tool to be tried first goes here */
const DEFAULT_TESTING: MenuToolId[] = ['mosque-reviews', 'mosques'];
/** The saved list holds the tools in testing, and with this in front the default ones that were opened */
const OPENED = '-';

let testing: ReadonlySet<MenuToolId> = new Set(DEFAULT_TESTING);
const listeners = new Set<() => void>();

const toSaved = (tools: ReadonlySet<MenuToolId>) =>
    [...tools, ...DEFAULT_TESTING.filter(id => !tools.has(id)).map(id => OPENED + id)];

const setTesting = (ids: unknown) => {
    const saved = Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
    testing = new Set([...DEFAULT_TESTING.filter(id => !saved.includes(OPENED + id)), ...saved.filter(id => !id.startsWith(OPENED))]);
    listeners.forEach(listener => listener());
};

export const getTestingTools = () => testing;

export const subscribeTestingTools = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};

/** The tool whose page this one is opened from, or is part of */
export const parentTool = (id: MenuToolId): MenuToolId | null => {
    if (id.startsWith('umrah-')) return 'umrah';
    if (id === 'classic-search' || id === 'topic-search') return 'search';
    if (MENU_TOOLS[id]?.params?.duaId) return 'duas';
    return parsePassageToolId(id) ? 'my-verses' : null;
};

/** A part goes with its whole: with Umrah in testing, so is a shortcut to its guide */
export const isInTesting = (tools: ReadonlySet<MenuToolId>, id: MenuToolId): boolean => {
    const parent = parentTool(id);
    return tools.has(id) || (parent !== null && tools.has(parent));
};

const configDoc = () => doc(db, 'config', 'menuTools');

export const watchTestingTools = (): (() => void) => {
    let answered = false;
    let stopped = false;
    void AsyncStorage.getItem(CACHE_KEY).then(cached => {
        if (cached && !answered && !stopped) setTesting(JSON.parse(cached));
    }).catch(() => { });
    const unsubscribe = onSnapshot(configDoc(), snapshot => {
        // Offline, a missing document only means it isn't on this device
        if (!snapshot.exists() && snapshot.metadata.fromCache) return;
        answered = true;
        setTesting(snapshot.data()?.testing);
        AsyncStorage.setItem(CACHE_KEY, JSON.stringify(toSaved(testing))).catch(() => { });
    }, error => console.warn('Could not follow the tools in testing:', error));
    return () => {
        stopped = true;
        unsubscribe();
    };
};

/** Owner only. The snapshot above shows the change at once, and takes it back if the server refuses it */
export const setToolTesting = (id: MenuToolId, inTesting: boolean) => {
    const next = new Set(testing);
    if (inTesting) next.add(id);
    else next.delete(id);
    return setDoc(configDoc(), { testing: toSaved(next), updatedAt: Date.now() });
};
