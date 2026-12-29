import { useSyncExternalStore } from 'react';
import { isOwnerUid } from '@/constants/admin';
import { useAuth } from '@/contexts/AuthContext';
import { roleOf, subscribeRole } from '@/services/roles';

/** The signed-in user's role; only the owner manages roles and views the app as someone else */
export const useRole = () => {
    const { user } = useAuth();
    const read = () => roleOf(user?.uid);
    const role = useSyncExternalStore(subscribeRole, read, read);
    return { role, isOwner: isOwnerUid(user?.uid), isAdmin: role === 'admin', isTester: role !== 'user' };
};
