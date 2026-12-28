import React, { useMemo, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { CircleCheck, Monitor } from 'lucide-react-native';
import { GoogleLogo } from '@/components/GoogleLogo';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { parseDesktopRequest, signInForDesktop } from '@/services/desktopSignIn';
import { createStyles } from './ProfileScreen.styles';

/** Opened by the desktop app in the reader's own browser; the address's hash says where the app waits, or "#tamam" afterwards */
export const DesktopSignInScreen: React.FC<{ hash?: string }> = ({ hash = '' }) => {
    const desktopRequest = useMemo(() => parseDesktopRequest(hash), [hash]);
    const desktopSignInDone = hash === '#tamam';
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const [failed, setFailed] = useState(false);

    const signIn = async () => {
        if (!desktopRequest) return;
        setFailed(false);
        try {
            await signInForDesktop(desktopRequest);
        } catch (error) {
            console.error('Error signing in for the desktop app:', error);
            setFailed(true);
        }
    };

    const Icon = desktopSignInDone ? CircleCheck : Monitor;
    const text = desktopSignInDone ? t('desktopSignIn.doneText')
        : !desktopRequest ? t('desktopSignIn.expired')
            : failed ? t('desktopSignIn.failed') : null;

    return (
        <SafeAreaView style={[common.container, { justifyContent: 'center' }]}>
            <View style={[common.sectionCard, styles.signInCard, { width: '90%', maxWidth: 440, alignSelf: 'center' }]}>
                <View style={styles.signInIcon}>
                    <Icon size={26} color={theme.featuredIcon} />
                </View>
                <Text style={styles.signInTitle}>{desktopSignInDone ? t('desktopSignIn.doneTitle') : t('desktopSignIn.title')}</Text>
                {text && <Text style={styles.signInText} accessibilityLiveRegion="polite">{text}</Text>}
                {desktopRequest && !desktopSignInDone && (
                    <View style={styles.signInButtons}>
                        <TouchableOpacity style={styles.googleButton} onPress={signIn} activeOpacity={0.8} accessibilityRole="button">
                            <GoogleLogo size={18} />
                            <Text style={styles.googleButtonText}>{t('profileScreen.signInWithGoogle')}</Text>
                        </TouchableOpacity>
                    </View>
                )}
            </View>
        </SafeAreaView>
    );
};
