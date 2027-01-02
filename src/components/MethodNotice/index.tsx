import React from 'react';
import { useTranslation } from 'react-i18next';
import { NoticeLine } from '@/components/NoticeLine';
import type { PrayerMethodId } from '@/data/prayerMethods';

interface MethodNoticeProps {
    chosen: PrayerMethodId;
    /** null while it isn't known */
    used: PrayerMethodId | null;
}

/** Says that the chosen prayer time method can't be used at the place, and which one stands in for it */
export const MethodNotice: React.FC<MethodNoticeProps> = ({ chosen, used }) => {
    const { t } = useTranslation();
    if (!used || used === chosen) return null;
    return <NoticeLine text={t('prayerMethods.fallback', { method: t(`prayerMethods.names.${chosen}`), used: t(`prayerMethods.names.${used}`) })} />;
};
