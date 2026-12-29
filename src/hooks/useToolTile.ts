import { useTranslation } from 'react-i18next';
import type { MenuTile } from '@/components/MenuTileGrid';
import { useTheme } from '@/contexts/ThemeContext';
import { MENU_TOOLS, SUBMENUS, SubmenuId } from '@/data/menuTools';

/** Tiles from the shared tool list (data/menuTools), so the menus and the shortcuts can't drift apart */
export const useToolTile = (navigate: (screen: any, params?: any) => void) => {
    const { t } = useTranslation();
    const { theme } = useTheme();
    const colorOf = (tone: 'quran' | 'worship') => (tone === 'quran' ? theme.iconPrimary : theme.accent);

    const tile = (id: string): MenuTile => {
        const tool = MENU_TOOLS[id];
        return {
            id,
            title: t(tool.titleKey),
            Icon: tool.Icon,
            color: colorOf(tool.tone),
            onPress: () => navigate(tool.screen, tool.params),
        };
    };

    const submenuTile = (id: SubmenuId): MenuTile => {
        const { titleKey, Icon, tone } = SUBMENUS[id];
        return { id: `menu-${id}`, title: t(titleKey), Icon, color: colorOf(tone), onPress: () => navigate('ToolMenu', { menu: id }) };
    };

    return { tile, submenuTile };
};
