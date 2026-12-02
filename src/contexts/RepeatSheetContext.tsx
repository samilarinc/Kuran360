import React, { createContext, ReactNode, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { RepeatSheet, RepeatSheetTarget } from '@/components/RepeatSheet';

interface RepeatSheetContextType {
    /** Opens the verse repeat sheet on a verse; `verseCount` (the surah's) is looked up when left out */
    openRepeatSheet: (surah: number, verse: number, verseCount?: number) => void;
}

const RepeatSheetContext = createContext<RepeatSheetContextType | null>(null);

/** Hosts the one verse repeat sheet that verses and the audio bar open. Needs AudioProvider above it. */
export const RepeatSheetProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [target, setTarget] = useState<RepeatSheetTarget | null>(null);
    const openCount = useRef(0);
    const openRepeatSheet = useCallback((surah: number, verse: number, verseCount?: number) => {
        setTarget({ id: ++openCount.current, surah, verse, verseCount });
    }, []);
    const close = useCallback(() => setTarget(null), []);
    const value = useMemo(() => ({ openRepeatSheet }), [openRepeatSheet]);

    return (
        <RepeatSheetContext.Provider value={value}>
            {children}
            <RepeatSheet target={target} onClose={close} />
        </RepeatSheetContext.Provider>
    );
};

export const useRepeatSheet = (): RepeatSheetContextType => {
    const context = useContext(RepeatSheetContext);
    if (!context) throw new Error('useRepeatSheet must be used within a RepeatSheetProvider');
    return context;
};
