import React, { useEffect } from 'react';
import { startIhramNotification } from '@/services/ihramNotification';

export const IhramNotificationSync: React.FC = () => {
    useEffect(startIhramNotification, []);
    return null;
};
