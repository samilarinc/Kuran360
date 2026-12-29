/**
 * The main menu's shortcuts row: the tools the user pinned (kept in settings, so they follow the account), or while
 * none is pinned, the ones they open most (counted on this device), so the row doesn't shift under a chosen set.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isAvailableTool, MenuToolId } from '@/data/menuTools';
import { isCapturingNavigation } from '@/navigation/webLinks';

const USAGE_KEY = 'menu.toolUsage.v1';

export const MAX_SHORTCUTS = 8;
/** Tools the automatic row shows */
export const AUTO_SHORTCUTS = 4;
/** Opens before a tool counts as often used */
const MIN_USES = 2;

export type ToolUsage = Record<string, number>;

let usage: ToolUsage | null = null;
const listeners = new Set<(usage: ToolUsage) => void>();

export const loadToolUsage = async (): Promise<ToolUsage> => {
    if (usage) return usage;
    try {
        const stored = await AsyncStorage.getItem(USAGE_KEY);
        usage = stored ? (JSON.parse(stored) as ToolUsage) : {};
    } catch {
        usage = {};
    }
    return usage;
};

export const subscribeToolUsage = (listener: (usage: ToolUsage) => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};

/** A tool was opened from a menu or the shortcuts row */
export const recordToolUse = async (id: string) => {
    // A web right click replays a tile's press only to find its address: that isn't an open
    if (!isAvailableTool(id) || isCapturingNavigation()) return;
    const current = await loadToolUsage();
    usage = { ...current, [id]: (current[id] ?? 0) + 1 };
    AsyncStorage.setItem(USAGE_KEY, JSON.stringify(usage)).catch(() => { });
    listeners.forEach(listener => listener(usage!));
};

/** The most opened tools, most first; ties keep the menus' order */
export const autoShortcuts = (counts: ToolUsage, available: readonly MenuToolId[]): MenuToolId[] =>
    available
        .map((id, index) => ({ id, index, count: counts[id] ?? 0 }))
        .filter(tool => tool.count >= MIN_USES)
        .sort((a, b) => b.count - a.count || a.index - b.index)
        .slice(0, AUTO_SHORTCUTS)
        .map(tool => tool.id);

/** Pinned tools this device can open, without repeats */
export const cleanPinned = (pinned: readonly string[] | undefined): MenuToolId[] =>
    [...new Set(pinned ?? [])].filter(isAvailableTool).slice(0, MAX_SHORTCUTS);

export const togglePinned = (pinned: readonly string[] | undefined, id: MenuToolId): string[] => {
    const list = [...new Set(pinned ?? [])];
    if (list.includes(id)) return list.filter(p => p !== id);
    return cleanPinned(list).length >= MAX_SHORTCUTS ? list : [...list, id];
};

/** Pins hidden for now (`isHidden`) keep their places; the shown ones around them take `shown`'s order */
export const keepHiddenPins = (pinned: readonly string[], shown: readonly string[], isHidden: (id: string) => boolean): string[] => {
    const next = [...shown];
    return pinned.map(id => (isHidden(id) ? id : next.shift()!));
};

export const movePinned = (pinned: readonly string[], id: string, by: -1 | 1): string[] => {
    const list = [...pinned];
    const from = list.indexOf(id);
    const to = from + by;
    if (from >= 0 && to >= 0 && to < list.length) [list[from], list[to]] = [list[to], list[from]];
    return list;
};
