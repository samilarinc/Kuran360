import React, { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlaskConical, ListChecks, Mail, CodeXml, Compass, Monitor, SlidersHorizontal, Droplet, Globe, Map } from 'lucide-react-native';
import { GitHubLogo, LinkedInLogo } from '@/components/BrandLogos';
import { useTranslation } from 'react-i18next';
import { restartGuides } from '@/services/guide';
import { DESKTOP_DOWNLOADS } from '@/utils/desktopApp';
import {
    AboutScreen as MsarincAboutScreen,
    type AboutSection,
    type AboutUpdate,
} from '@msarinc/ui';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useRole } from '@/hooks/useRole';
import { hasTesterRequest, removeTesterRequest, requestTesting } from '@/services/roles';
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
    const { user, userProfile } = useAuth();
    const { role, isTester } = useRole();
    const uid = user?.uid;
    const [requested, setRequested] = useState(false);

    useEffect(() => {
        setRequested(false);
        if (!uid || isTester) return;
        let left = false;
        hasTesterRequest(uid).then(sent => { if (!left) setRequested(sent); }).catch(() => { });
        return () => { left = true; };
    }, [uid, isTester]);

    const toggleRequest = async () => {
        if (!uid) {
            navigation.navigate('Profile');
            return;
        }
        setRequested(!requested);
        try {
            await (requested ? removeTesterRequest(uid) : requestTesting(uid, userProfile?.displayName || user?.displayName || '', (user?.emailVerified && user.email) || ''));
        } catch (error) {
            console.error('Error sending the tester request:', error);
            setRequested(requested);
            Alert.alert(t('testing.request'), t('testing.saveError'));
        }
    };

    const sections: AboutSection[] = [
        { title: t('roles.title'), text: t(`roles.${role}`) },
        { title: t('about.projectSectionTitle'), text: t('about.projectSectionText') },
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
                        isTester
                            ? { icon: ListChecks, label: t('screenTitles.testing'), url: '/testing', onPress: () => navigation.navigate('Testing') }
                            : { icon: FlaskConical, label: t(requested ? 'testing.requested' : 'testing.request'), url: '/about', onPress: toggleRequest },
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
