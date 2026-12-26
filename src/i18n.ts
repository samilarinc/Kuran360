import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { commonResources } from '@msarinc/i18n-common';
import tr from './locales/tr.json';
import en from './locales/en.json';

void i18n.use(initReactI18next).init({
    resources: {
        tr: { translation: tr, common: commonResources.tr },
        en: { translation: en, common: commonResources.en },
    },
    lng: 'tr',
    fallbackLng: 'tr',
    interpolation: { escapeValue: false },
});

const LANGUAGE_KEY = 'app.language';

/** Applies the language picked earlier (before the first screen shows) and keeps the one picked from now on */
export const restoreLanguage = async (): Promise<void> => {
    try {
        const saved = await AsyncStorage.getItem(LANGUAGE_KEY);
        if (saved === 'tr' || saved === 'en') await i18n.changeLanguage(saved);
    } catch (error) {
        console.warn('Could not read the saved language:', error);
    }
    i18n.on('languageChanged', (language) => {
        AsyncStorage.setItem(LANGUAGE_KEY, language).catch(error => console.warn('Could not save the language:', error));
    });
};

export default i18n;
