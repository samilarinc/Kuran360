import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Mail, CodeXml, Compass, Monitor, SlidersHorizontal, Droplet, Globe, Map } from 'lucide-react-native';
import { GitHubLogo, LinkedInLogo } from '@/components/BrandLogos';
import { useTranslation } from 'react-i18next';
import { restartGuides } from '@/services/guide';
import { DESKTOP_DOWNLOADS } from '@/utils/desktopApp';
import {
    AboutScreen as MsarincAboutScreen,
    type AboutSection,
    type AboutUpdate,
} from '@msarinc/ui';
import { useTheme } from '@/contexts/ThemeContext';
import { AppHeader } from '@/components/AppHeader';
import { MENU_MAX_WIDTH } from '@/components/MenuTileGrid/index.styles';
import { SPACING } from '@/theme';

// The main menu's column, so the page is as wide as the menu it opens from
const CONTENT_STYLE = { maxWidth: MENU_MAX_WIDTH, paddingHorizontal: SPACING.lg };

interface AboutScreenProps {
    navigation: any;
}

const AboutScreenContent: React.FC<AboutScreenProps> = ({ navigation }) => {
    const { t } = useTranslation();

    const sections: AboutSection[] = [
        { title: t('about.projectSectionTitle'), text: t('about.projectSectionText') },
        {
            title: t('about.bugsSectionTitle'),
            text: (t('about.bugsSectionBullets', { returnObjects: true }) as string[]).map((b) => `• ${b}`).join('\n'),
        },
        {
            title: t('about.creditsSectionTitle'),
            text: (t('about.creditsSectionBullets', { returnObjects: true }) as string[]).map((b) => `• ${b}`).join('\n'),
        },
        { title: t('about.mealCreditsTitle'), text: t('about.mealCreditsText') },
        { title: t('about.hadithCreditsTitle'), text: t('about.hadithCreditsText') },
        {
            title: t('about.updatesSectionTitle'),
            updates: t('about.updates', { returnObjects: true }) as AboutUpdate[],
        },
    ];

    return (
        <MsarincAboutScreen
            profile={{
                avatar: require('../../public/favicon.png'),
                name: 'Muhammed Şamil Arınç',
                role: t('about.role'),
                support: { icon: Droplet, label: t('about.buyMeZamzam'), url: 'https://buymeacoffee.com/msarinc' },
                contacts: [
                    { icon: Mail, label: t('about.email'), url: 'mailto:msamilarinc@gmail.com' },
                    { icon: GitHubLogo, label: 'GitHub', url: 'https://github.com/samilarinc' },
                    { icon: CodeXml, label: t('about.sourceCode'), url: 'https://github.com/samilarinc/Kuran360' },
                    { icon: LinkedInLogo, label: 'LinkedIn', url: 'https://www.linkedin.com/in/samil-arinc/' },
                    { icon: Globe, label: t('about.website'), url: 'https://www.msarinc.com.tr' },
                ],
                appLinks: {
                    title: t('about.appLinksTitle'),
                    links: [
                        { icon: Map, label: t('screenTitles.roadmap'), url: '/roadmap', onPress: () => navigation.navigate('Roadmap') },
                        { icon: Compass, label: t('guide.title'), url: '/', onPress: () => { restartGuides(); navigation.navigate('Main'); } },
                        { icon: SlidersHorizontal, label: t('welcome.tour'), url: '/tanitim', onPress: () => navigation.navigate('Welcome') },
                        ...DESKTOP_DOWNLOADS.map(({ id, url }) => ({ icon: Monitor, label: t(`about.desktop.${id}`), url })),
                    ],
                },
            }}
            sections={sections}
            contentStyle={CONTENT_STYLE}
        />
    );
};

export const AboutScreen: React.FC<AboutScreenProps> = ({ navigation }) => {
    const { t } = useTranslation();
    const { common: styles } = useTheme();
    return (
        <SafeAreaView edges={['left', 'right']} style={styles.container}>
            <AppHeader
                title={t('screenTitles.about')}
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />
            <AboutScreenContent navigation={navigation} />
        </SafeAreaView>
    );
};
