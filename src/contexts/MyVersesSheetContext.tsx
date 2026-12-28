import React, { createContext, ReactNode, useCallback, useContext, useMemo, useState } from 'react';
import { MyVersesSheet } from '@/components/MyVersesSheet';

interface MyVersesSheetContextType {
    /** Opens the sheet that adds a passage starting at this verse */
    openMyVersesSheet: (surah: number, verse: number) => void;
}

const MyVersesSheetContext = createContext<MyVersesSheetContextType | null>(null);

/** One sheet for every verse card and menu, outside the menus that close as it opens */
export const MyVersesSheetProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [startAt, setStartAt] = useState<{ surah: number; verse: number }>();
    const [visible, setVisible] = useState(false);

    const openMyVersesSheet = useCallback((surah: number, verse: number) => {
        setStartAt({ surah, verse });
        setVisible(true);
    }, []);
    const value = useMemo(() => ({ openMyVersesSheet }), [openMyVersesSheet]);

    return (
        <MyVersesSheetContext.Provider value={value}>
            {children}
            {startAt && <MyVersesSheet visible={visible} startAt={startAt} onClose={() => setVisible(false)} />}
        </MyVersesSheetContext.Provider>
    );
};

export const useMyVersesSheet = (): MyVersesSheetContextType => {
    const context = useContext(MyVersesSheetContext);
    if (!context) throw new Error('useMyVersesSheet must be used within MyVersesSheetProvider');
    return context;
};
