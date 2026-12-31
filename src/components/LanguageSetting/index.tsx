import React from 'react';
import { useTranslation } from 'react-i18next';
import { SettingChoiceCard } from '@/components/SettingChoiceCard';

const LANGUAGES = [
    { value: 'tr', label: 'Türkçe' },
    { value: 'en', label: 'English' },
];

/** The app's language, at the top of Settings */
export const LanguageSetting: React.FC = () => {
    const { t, i18n } = useTranslation();
    return (
        <SettingChoiceCard
            title={t('settingsScreen.languageLabel')}
            options={LANGUAGES}
            value={i18n.language}
            onChange={code => { void i18n.changeLanguage(code); }}
        />
    );
};
