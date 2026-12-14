import React, { createContext, useCallback, useContext, useMemo, useState, ReactNode } from 'react';
import { addDoc, collection } from 'firebase/firestore';
import { db } from '@/services/firebase';
import { useAuth } from './AuthContext';
import { isAdminUid } from '@/constants/admin';

/**
 * Admin only: open the app as another user, read-only, to reproduce their bug reports.
 * While active, the data contexts show that user's bookmarks, dua list, last read and settings,
 * and write nothing (neither to Firestore nor to this device's storage).
 */
export type ViewAsTarget = { uid: string; name: string };

type ViewAsContextType = {
    /** The user being viewed, or null when the admin sees their own data */
    viewAs: ViewAsTarget | null;
    startViewAs: (target: ViewAsTarget) => void;
    stopViewAs: () => void;
};

const ViewAsContext = createContext<ViewAsContextType>({ viewAs: null, startViewAs: () => {}, stopViewAs: () => {} });

export const ViewAsProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const { user } = useAuth();
    const [target, setTarget] = useState<ViewAsTarget | null>(null);
    const isAdmin = isAdminUid(user?.uid);

    const startViewAs = useCallback((next: ViewAsTarget) => {
        if (!isAdmin || !user || next.uid === user.uid) return;
        setTarget(next);
        // Every use is logged; the rules let only the admin write and read this collection
        addDoc(collection(db, 'adminViewAsLog'), { adminUid: user.uid, targetUid: next.uid, startedAt: Date.now() })
            .catch((error) => console.error('Error logging view-as:', error));
    }, [isAdmin, user]);

    const stopViewAs = useCallback(() => setTarget(null), []);

    // Signing out (or into another account) ends it
    const viewAs = isAdmin ? target : null;
    const value = useMemo(() => ({ viewAs, startViewAs, stopViewAs }), [viewAs, startViewAs, stopViewAs]);

    return <ViewAsContext.Provider value={value}>{children}</ViewAsContext.Provider>;
};

export const useViewAs = (): ViewAsContextType => useContext(ViewAsContext);
