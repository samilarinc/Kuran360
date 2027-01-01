import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Footprints, ListChecks, Navigation, BookHeart } from 'lucide-react-native';
import { AppHeader } from '@/components/AppHeader';
import { MenuTileGrid, type MenuTile } from '@/components/MenuTileGrid';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { FONT_SIZES, SPACING, Theme } from '@/theme';

interface UmrahMenuScreenProps {
    navigation: any;
}

export const UmrahMenuScreen: React.FC<UmrahMenuScreenProps> = ({ navigation }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();

    const menuItems: MenuTile[] = [
        {
            id: 'umrah-guide',
            // Headline item, full width above the others
            featured: true,
            title: t('umrahMenuScreen.guideTitle'),
            Icon: Footprints,
            color: theme.accent,
            onPress: () => navigation.navigate('UmrahGuide'),
        },
        {
            id: 'umrah-checklist',
            title: t('umrahMenuScreen.checklistTitle'),
            Icon: ListChecks,
            color: theme.accent,
            onPress: () => navigation.navigate('UmrahChecklist'),
        },
        {
            id: 'umrah-progress',
            title: t('umrahMenuScreen.progressTitle'),
            Icon: Navigation,
            color: theme.accent,
            onPress: () => navigation.navigate('UmrahProgress'),
        },
        {
            id: 'umrah-duas',
            title: t('umrahMenuScreen.duasTitle'),
            Icon: BookHeart,
            color: theme.accent,
            onPress: () => navigation.navigate('UmrahDuas'),
        },
    ];

    const styles = useThemedStyles(createStyles);

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('screenTitles.umrahMenu')}
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />
            <ScrollView keepPlace="visit" style={common.flex1} contentContainerStyle={common.listContent}>
                <View style={styles.header}>
                    <Text style={styles.headerTitle}>
                        {t('umrahMenuScreen.header')}
                    </Text>
                </View>

                <MenuTileGrid items={menuItems} />

            </ScrollView>
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme) => {
    return StyleSheet.create({
    header: {
        marginBottom: SPACING.xl,
        alignItems: 'center',
    },
    headerTitle: {
        fontSize: FONT_SIZES.xlarge,
        fontWeight: 'bold',
        marginBottom: SPACING.xs,
        color: theme.text,
        textAlign: 'center',
    },
    });
};
