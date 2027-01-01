import React from 'react';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { BookOpenText, HandHeart, ListChecks, BookHeart } from 'lucide-react-native';
import { AppHeader } from '@/components/AppHeader';
import { DuaReader } from '@/components/DuaReader';
import { MenuTileGrid, type MenuTile } from '@/components/MenuTileGrid';
import { useTheme } from '@/contexts/ThemeContext';
import { DUAS } from '@/data/duas';
import { duaToolId } from '@/data/menuTools';

interface DuasScreenProps {
    navigation: any;
    /** The open dua; the list when not given. */
    duaId?: string;
}

/** The doors to the duas, and the ready-made dua that is open */
export const DuasScreen: React.FC<DuasScreenProps> = ({ navigation, duaId }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const dua = DUAS.find(d => d.id === duaId);

    if (dua) return <DuaReader dua={dua} onBack={() => navigation.goBack()} onHome={() => navigation.navigate('Main')} />;

    // Same tile grid as the main menu and its submenus
    const menuItems: MenuTile[] = [
        {
            id: 'quran-duas',
            title: t('quranDuas.title'),
            Icon: BookOpenText,
            color: theme.accent,
            onPress: () => navigation.navigate('QuranDuas'),
        },
        {
            id: 'dua-list',
            title: t('mainScreen.menu.duaList'),
            Icon: ListChecks,
            color: theme.accent,
            onPress: () => navigation.navigate('DuaList'),
        },
        // Also under Umrah; here so all duas have one door
        {
            id: 'umrah-duas',
            title: t('umrahMenuScreen.duasTitle'),
            Icon: BookHeart,
            color: theme.accent,
            onPress: () => navigation.navigate('UmrahDuas'),
        },
        ...DUAS.map(item => ({
            id: duaToolId(item.id),
            title: t(`duas.items.${item.id}.title`),
            Icon: HandHeart,
            color: theme.accent,
            onPress: () => navigation.navigate('Duas', { duaId: item.id }),
        })),
    ];

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('duas.title')}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />
            <ScrollView keepPlace="visit" style={common.flex1} contentContainerStyle={common.listContent}>
                <MenuTileGrid items={menuItems} />
            </ScrollView>
        </SafeAreaView>
    );
};
