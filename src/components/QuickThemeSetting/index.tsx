import React from 'react';
import { useTheme as useMsarincTheme } from '@msarinc/ui';
import type { ThemePreference } from '@msarinc/theme-core';
import { Sun, Moon, Zap, SunMoon, type LucideIcon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { SettingChoiceCard } from '@/components/SettingChoiceCard';

const OPTIONS: { value: ThemePreference; Icon: LucideIcon; labelKey: string }[] = [
    { value: 'system', Icon: SunMoon, labelKey: 'settingsScreen.theme.system' },
    { value: 'light', Icon: Sun, labelKey: 'settingsScreen.theme.light' },
    { value: 'dark', Icon: Moon, labelKey: 'settingsScreen.theme.dark' },
    { value: 'lights-out', Icon: Zap, labelKey: 'settingsScreen.theme.lightsOut' },
];

/** Theme choice at the top of Settings */
export const QuickThemeSetting: React.FC = () => {
    const { preference, setTheme } = useMsarincTheme();
    const { t } = useTranslation();
    return (
        <SettingChoiceCard
            title={t('settingsScreen.themeLabel')}
            options={OPTIONS.map(({ labelKey, ...option }) => ({ ...option, label: t(labelKey) }))}
            value={preference}
            onChange={setTheme}
        />
    );
};
