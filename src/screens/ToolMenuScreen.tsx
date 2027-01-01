import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { MenuTileGrid } from '@/components/MenuTileGrid';
import { ScrollView } from '@/components/Scrollable';
import { useTheme } from '@/contexts/ThemeContext';
import { isAvailableTool, SUBMENUS, SubmenuId } from '@/data/menuTools';
import { useToolTile } from '@/hooks/useToolTile';

interface ToolMenuScreenProps {
    navigation: any;
    menu: SubmenuId;
}

/** One of the main menu's submenus (SUBMENUS in data/menuTools) */
export const ToolMenuScreen: React.FC<ToolMenuScreenProps> = ({ navigation, menu }) => {
    const { common } = useTheme();
    const { t } = useTranslation();
    const { tile } = useToolTile(navigation.navigate);
    const { titleKey, tools } = SUBMENUS[menu];

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t(titleKey)}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />
            <ScrollView keepPlace="visit" style={common.flex1} contentContainerStyle={common.listContent}>
                <MenuTileGrid items={tools.filter(isAvailableTool).map(id => tile(id))} />
            </ScrollView>
        </SafeAreaView>
    );
};
