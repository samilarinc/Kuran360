import { useCallback, useSyncExternalStore } from 'react';
import type { MenuToolId } from '@/data/menuTools';
import { getTestingTools, isInTesting, subscribeTestingTools } from '@/services/toolAccess';

/** Which menu tools are kept for testers */
export const useTestingTools = () => {
    const testing = useSyncExternalStore(subscribeTestingTools, getTestingTools, getTestingTools);
    const isTesting = useCallback((id: MenuToolId) => isInTesting(testing, id), [testing]);
    return { testing, isTesting };
};
