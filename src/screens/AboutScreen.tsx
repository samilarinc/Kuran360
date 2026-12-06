import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { Mail, CodeXml, Droplet, Globe, Map } from 'lucide-react-native';
import { GitHubLogo, LinkedInLogo } from '@/components/BrandLogos';
import { useTranslation } from 'react-i18next';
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

// The app's own scheme ("kuran360", another one in the dev build): a link back into the app opens its screen
const APP_SCHEME = [Constants.expoConfig?.scheme].flat()[0] || 'kuran360';
const ROADMAP_URL = Platform.OS === 'web' ? '/roadmap' : `${APP_SCHEME}://roadmap`;

interface AboutScreenProps {
    navigation: any;
}

const AboutScreenContent: React.FC = () => {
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
        {
            title: t('about.roadmapSectionTitle'),
            text: t('about.roadmapSectionText'),
            links: [{ icon: Map, label: t('about.roadmapLink'), url: ROADMAP_URL }],
        },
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
                    { icon: Mail, label: 'Email', url: 'mailto:msamilarinc@gmail.com' },
                    { icon: GitHubLogo, label: 'GitHub', url: 'https://github.com/samilarinc' },
                    { icon: CodeXml, label: t('about.sourceCode'), url: 'https://github.com/samilarinc/Kuran360' },
                    { icon: LinkedInLogo, label: 'LinkedIn', url: 'https://www.linkedin.com/in/samil-arinc/' },
                    { icon: Globe, label: 'Website', url: 'https://www.msarinc.com.tr' },
                ],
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
            <AboutScreenContent />
        </SafeAreaView>
    );
};
