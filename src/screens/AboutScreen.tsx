import React, { useState } from 'react';
import { Linking, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Check, Copy, Download, Mail, CodeXml, Compass, Monitor, Droplet, Globe, Map } from 'lucide-react-native';
import { LinkedInLogo } from '@/components/BrandLogos';
import { useTranslation } from 'react-i18next';
import { restartGuides } from '@/services/guide';
import { MAP_REGIONS } from '@/services/mapPacks';
import { copyToClipboard } from '@/navigation/webLinks';
import { DESKTOP_DOWNLOADS, LINUX_INSTALL_COMMAND, OFFERS_DESKTOP_APP } from '@/utils/desktopApp';
import {
    AboutScreen as MsarincAboutScreen,
    type AboutSection,
    type AboutUpdate,
} from '@msarinc/ui';
import { useTheme } from '@/contexts/ThemeContext';
import { AppHeader } from '@/components/AppHeader';
import { VerseActionsSheet, type VerseAction } from '@/components/VerseActionsSheet';
import { getAppVersionText } from '@/utils/appVersion';
import { MENU_MAX_WIDTH } from '@/components/MenuTileGrid/index.styles';
import { SPACING } from '@/theme';

// The main menu's column, so the page is as wide as the menu it opens from
const CONTENT_STYLE = { maxWidth: MENU_MAX_WIDTH, paddingHorizontal: SPACING.lg };

interface AboutScreenProps {
    navigation: any;
}

const AboutScreenContent: React.FC<AboutScreenProps> = ({ navigation }) => {
    const { t, i18n } = useTranslation();
    const [showsDownloads, setShowsDownloads] = useState(false);
    const [copied, setCopied] = useState(false);

    const downloads: VerseAction[] = DESKTOP_DOWNLOADS.map(({ id, url }) => ({
        key: id, icon: Download, label: t(`about.desktop.${id}`), onPress: () => { Linking.openURL(url).catch(() => { }); },
    }));
    if (Platform.OS === 'web') {
        downloads.splice(1, 0, {
            key: 'command',
            icon: copied ? Check : Copy,
            label: t(copied ? 'common.copied' : 'about.desktop.command'),
            onPress: () => { copyToClipboard(LINUX_INSTALL_COMMAND); setCopied(true); },
            keepsOpen: true,
        });
    }

    const sections: AboutSection[] = [
        { title: t('about.projectSectionTitle'), text: t('about.projectSectionText') },
        {
            title: t('about.creditsSectionTitle'),
            text: (t('about.creditsSectionBullets', { returnObjects: true }) as string[]).map((b) => `• ${b}`).join('\n'),
        },
        { title: t('about.mealCreditsTitle'), text: t('about.mealCreditsText') },
        { title: t('about.hadithCreditsTitle'), text: t('about.hadithCreditsText') },
        {
            title: t('about.mapCreditsTitle'),
            text: t('about.mapCreditsText'),
            // The packs' own descriptions: an address without a file name would open the app
            items: MAP_REGIONS.map(({ id }) => {
                const url = `kuran360.com/map-packs/${id}.json`;
                return { title: t(`umrahMap.regions.${id}`), subtitle: url, onPress: () => { void Linking.openURL(`https://${url}`); } };
            }),
        },
        {
            title: t('about.updatesSectionTitle'),
            updates: t('about.updates', { returnObjects: true }) as AboutUpdate[],
        },
    ];

    return (
        <>
            <MsarincAboutScreen
                profile={{
                    avatar: require('../../public/favicon.png'),
                    name: 'Muhammed Şamil Arınç',
                    role: t('about.role'),
                    support: { icon: Droplet, label: t('about.buyMeZamzam'), url: 'https://buymeacoffee.com/msarinc' },
                    contacts: [
                        { icon: Mail, label: t('about.email'), url: 'mailto:msamilarinc@gmail.com' },
                        { icon: CodeXml, label: t('about.sourceCode'), url: 'https://github.com/samilarinc/Kuran360' },
                        { icon: LinkedInLogo, label: 'LinkedIn', url: 'https://www.linkedin.com/in/samil-arinc/' },
                        { icon: Globe, label: t('about.website'), url: 'https://www.msarinc.com.tr' },
                    ],
                    appLinks: {
                        title: t('about.appLinksTitle'),
                        links: [
                            { icon: Map, label: t('screenTitles.roadmap'), url: '/roadmap', onPress: () => navigation.navigate('Roadmap') },
                            { icon: Compass, label: t('guide.title'), url: '/tanitim', onPress: () => { restartGuides(); navigation.navigate('Welcome'); } },
                            ...(OFFERS_DESKTOP_APP ? [{ icon: Monitor, label: t('about.desktop.title'), url: '/desktop', onPress: () => setShowsDownloads(true) }] : []),
                        ],
                    },
                }}
                sections={sections}
                footer={getAppVersionText(t, i18n.language) ?? undefined}
                contentStyle={CONTENT_STYLE}
            />
            <VerseActionsSheet
                visible={showsDownloads}
                title={t('about.desktop.title')}
                actions={downloads}
                onClose={() => { setShowsDownloads(false); setCopied(false); }}
            />
        </>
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
