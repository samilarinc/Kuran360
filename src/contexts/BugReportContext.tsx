import { Vibration } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { useCallback, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BugReportProvider as SharedBugReportProvider, BugReportSubmission, useBugReport } from '@msarinc/ui';
import { useAuth } from '@/contexts/AuthContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useShakeDetector } from '@/hooks/useShakeDetector';
import { submitBugReport } from '@/services/bugReport';

export { useBugReport };

const SHAKE_VIBRATION_MS = 80;

// A short buzz tells the user the report screen opened because of the shake. A plain vibration, not a haptic
// effect: Android skips haptic effects when the system's touch feedback is turned off.
const ShakeToReport: React.FC = () => {
    const { openBugReport, isOpen } = useBugReport();
    const openFromShake = useCallback(() => {
        Vibration.vibrate(SHAKE_VIBRATION_MS);
        openBugReport();
    }, [openBugReport]);
    useShakeDetector(openFromShake, !isOpen);
    return null;
};

export const BugReportProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const { t, i18n } = useTranslation();
    const { user, userProfile } = useAuth();
    const { settings } = useSettings();
    const insets = useSafeAreaInsets();

    const onSubmit = useCallback(
        ({ message, name, email, screen }: BugReportSubmission) =>
            submitBugReport({
                message,
                name,
                email,
                uid: user?.uid ?? null,
                screen,
                language: i18n.language,
                settings,
            }),
        [user, i18n.language, settings],
    );

    return (
        <SharedBugReportProvider
            onSubmit={onSubmit}
            bottomInset={insets.bottom + 16}
            initialName={user ? userProfile?.displayName || user.displayName || undefined : undefined}
            initialEmail={user?.email || undefined}
            labels={{
                title: t('bugReport.title'),
                message: t('bugReport.messageLabel'),
                messagePlaceholder: t('bugReport.messagePlaceholder'),
                name: t('bugReport.nameLabel'),
                namePlaceholder: t('bugReport.namePlaceholder'),
                email: t('bugReport.emailLabel'),
                emailPlaceholder: t('bugReport.emailPlaceholder'),
                changeContact: t('bugReport.changeContact'),
                attached: t('bugReport.attachedInfo'),
                submit: t('bugReport.submit'),
                close: t('bugReport.close'),
                messageRequired: t('bugReport.messageRequired'),
                submitFailed: t('bugReport.submitError'),
                sentTitle: t('bugReport.successTitle'),
                sentMessage: t('bugReport.successMessage'),
            }}
        >
            {children}
            <ShakeToReport />
        </SharedBugReportProvider>
    );
};
