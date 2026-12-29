/**
 * Menu tools the owner keeps for testers, in config/menuTools: they leave the menus and shortcuts and are listed on the
 * testers' page. Only hides them: an address still opens the page. Followed live, so a change reaches open apps.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MENU_TOOLS, MenuToolId, parsePassageToolId } from '@/data/menuTools';
import { doc, onSnapshot, setDoc } from '@/services/firestore';
import { db } from '@/services/firebase';

const CACHE_KEY = 'toolAccess.v1';
/** Until the owner has chosen */
const DEFAULT_TESTING: MenuToolId[] = ['mosque-reviews'];

let testing: ReadonlySet<MenuToolId> = new Set(DEFAULT_TESTING);
const listeners = new Set<() => void>();

const setTesting = (ids: unknown) => {
    testing = new Set(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : DEFAULT_TESTING);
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
        AsyncStorage.setItem(CACHE_KEY, JSON.stringify([...testing])).catch(() => { });
    }, error => console.warn('Could not follow the tools in testing:', error));
    return () => {
        stopped = true;
        unsubscribe();
    };
};

/** Owner only. The snapshot above shows the change at once, and takes it back if the server refuses it */
export const setToolTesting = (id: MenuToolId, inTesting: boolean) => {
    const next = [...testing].filter(other => other !== id);
    if (inTesting) next.push(id);
    return setDoc(configDoc(), { testing: next, updatedAt: Date.now() });
};
