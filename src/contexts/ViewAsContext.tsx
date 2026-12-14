import { useCallback } from 'react';
import { addDoc, collection } from '@/services/firestore';
import { db } from '@/services/firebase';
import { useAuth } from './AuthContext';
import { isAdminUid } from '@/constants/admin';
import { enterViewAs, exitViewAs, ViewAsTarget } from '@/services/viewAsMode';

export type { ViewAsTarget };

/**
 * Admin only: open the whole app as another user, read-only, to see what they see (services/viewAsMode.ts).
 * Starting and ending it restarts the app.
 */
export const useViewAs = () => {
    const { realUser, viewAs } = useAuth();

    const startViewAs = useCallback(async (target: ViewAsTarget) => {
        if (!realUser || !isAdminUid(realUser.uid) || target.uid === realUser.uid) return;
        // Every use is logged; the rules let only the admin write and read this collection
        await addDoc(collection(db, 'adminViewAsLog'), { adminUid: realUser.uid, targetUid: target.uid, startedAt: Date.now() })
            .catch((error) => console.error('Error logging view-as:', error));
        await enterViewAs(target);
    }, [realUser]);

    return { viewAs, startViewAs, stopViewAs: exitViewAs };
};
