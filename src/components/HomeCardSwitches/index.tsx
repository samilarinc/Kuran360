import React from 'react';
import { useTranslation } from 'react-i18next';
import { BookMarked, History, Landmark, Quote, Zap } from 'lucide-react-native';
import { SettingItem } from '@/components/SettingItem';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme } from '@/contexts/ThemeContext';

/** A switch for each optional part of the main menu */
export const HomeCardSwitches: React.FC = () => {
    const { theme } = useTheme();
    const { t } = useTranslation();
    const { settings, updateSettings } = useSettings();

    return (
        <>
            <SettingItem
                title={t('hadiths.daily')}
                value={!settings.hideDailyHadith}
                onValueChange={value => updateSettings({ hideDailyHadith: !value })}
                icon={<Quote size={18} color={theme.iconPrimary} />}
                theme={theme}
            />
            <SettingItem
                title={t('siyer.daily')}
                value={!settings.hideDailySiyer}
                onValueChange={value => updateSettings({ hideDailySiyer: !value })}
                icon={<History size={18} color={theme.iconPrimary} />}
                theme={theme}
            />
            <SettingItem
                title={t('shortcuts.title')}
                value={!settings.hideMenuShortcuts}
                onValueChange={value => updateSettings({ hideMenuShortcuts: !value })}
                icon={<Zap size={18} color={theme.iconPrimary} />}
                theme={theme}
            />
            <SettingItem
                title={t('floatingButton.resumeSetting')}
                value={!settings.hideResumeButton}
                onValueChange={value => updateSettings({ hideResumeButton: !value })}
                icon={<BookMarked size={18} color={theme.iconPrimary} />}
                theme={theme}
            />
            <SettingItem
                title={t('floatingButton.reminderSetting')}
                value={!settings.hidePrayerReminder}
                onValueChange={value => updateSettings({ hidePrayerReminder: !value })}
                icon={<Landmark size={18} color={theme.iconPrimary} />}
                theme={theme}
            />
        </>
    );
};
