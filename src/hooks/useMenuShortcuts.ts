import { useEffect, useMemo, useState } from 'react';
import { useSettings } from '@/contexts/SettingsContext';
import { AVAILABLE_TOOLS, MenuToolId } from '@/data/menuTools';
import {
    autoShortcuts, cleanPinned, loadToolUsage, MAX_SHORTCUTS, movePinned, subscribeToolUsage, togglePinned, ToolUsage,
} from '@/services/menuShortcuts';

/** The shortcuts row's tools and the pin actions (see services/menuShortcuts) */
export const useMenuShortcuts = () => {
    const { settings, updateSettings } = useSettings();
    const [usage, setUsage] = useState<ToolUsage>({});

    useEffect(() => {
        let alive = true;
        void loadToolUsage().then(u => { if (alive) setUsage(u); });
        const unsubscribe = subscribeToolUsage(setUsage);
        return () => { alive = false; unsubscribe(); };
    }, []);

    const pinned = useMemo(() => cleanPinned(settings.menuShortcuts), [settings.menuShortcuts]);
    const auto = pinned.length === 0;
    const shown: MenuToolId[] = auto ? autoShortcuts(usage, AVAILABLE_TOOLS) : pinned;

    const isPinned = (id: MenuToolId) => pinned.includes(id);
    const isFull = pinned.length >= MAX_SHORTCUTS;
    /** False when the row is full and the tool was not pinned */
    const toggle = (id: MenuToolId) => {
        if (!isPinned(id) && isFull) return false;
        // Pinning something brings a hidden row back, so the pin is not lost from sight
        updateSettings(isPinned(id)
            ? { menuShortcuts: togglePinned(pinned, id) }
            : { menuShortcuts: togglePinned(pinned, id), hideMenuShortcuts: false });
        return true;
    };
    const move = (id: MenuToolId, by: -1 | 1) => updateSettings({ menuShortcuts: movePinned(pinned, id, by) });

    const hidden = !!settings.hideMenuShortcuts;
    const setHidden = (value: boolean) => updateSettings({ hideMenuShortcuts: value });

    return { shown, auto, pinned, isPinned, isFull, toggle, move, hidden, setHidden };
};
