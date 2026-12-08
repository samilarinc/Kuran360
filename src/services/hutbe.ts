import { Alert, Platform } from 'react-native';
import type { TFunction } from 'i18next';

/**
 * Opens this week's Friday sermon when its PDF is up; until it is published, says so instead of an empty viewer.
 * Many hosts answer a missing file with index.html, so only a PDF content type counts.
 */
export const openHutbe = async (navigate: () => void, t: TFunction) => {
    try {
        const baseUrl = Platform.OS === 'web' ? '' : 'https://kuran360.com';
        const response = await fetch(baseUrl + '/hutbe/hutbe.pdf', { method: 'HEAD' });
        const contentType = response.headers.get('content-type');
        if (response.ok && contentType?.includes('application/pdf')) navigate();
        else Alert.alert(t('prayerMenu.hutbeInfoTitle'), t('prayerMenu.hutbeInfoMessage'));
    } catch {
        Alert.alert(t('prayerMenu.hutbeErrorTitle'), t('prayerMenu.hutbeErrorMessage'));
    }
};
