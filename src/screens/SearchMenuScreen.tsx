import React from 'react';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Lightbulb, Search, AudioLines } from 'lucide-react-native';
import { AppHeader } from '@/components/AppHeader';
import { MenuTileGrid, type MenuTile } from '@/components/MenuTileGrid';
import { useTheme } from '@/contexts/ThemeContext';

interface SearchMenuScreenProps {
    navigation: any;
}

export const SearchMenuScreen: React.FC<SearchMenuScreenProps> = ({ navigation }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();

    const menuItems: MenuTile[] = [
        {
            id: 'classic-search',
            title: t('searchMenu.classicTitle'),
            Icon: Search,
            color: theme.iconPrimary,
            onPress: () => navigation.navigate('Search'),
        },
        {
            id: 'topic-search',
            title: t('searchMenu.topicTitle'),
            Icon: Lightbulb,
            color: theme.iconPrimary,
            onPress: () => navigation.navigate('TopicSearch'),
        },
        // Finding a verse by voice is a search too; this menu only exists where speech recognition does
        {
            id: 'verse-finder',
            title: t('mainScreen.menu.verseFinder'),
            Icon: AudioLines,
            color: theme.iconPrimary,
            onPress: () => navigation.navigate('VerseFinder'),
        },
    ];

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('searchMenu.title')}
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />
            <ScrollView keepPlace="visit" style={common.flex1} contentContainerStyle={common.listContent}>
                <MenuTileGrid items={menuItems} />
            </ScrollView>
        </SafeAreaView>
    );
};
