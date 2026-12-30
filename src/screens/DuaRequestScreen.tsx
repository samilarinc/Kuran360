import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, Alert, StyleSheet } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { LoadingView } from '@/components/LoadingView';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { doc, getDoc, collection } from '@/services/firestore';
import { auth, db } from '@/services/firebase';
import { createWithQuota } from '@/services/quota';

import { FONT_SIZES, SPACING, Theme } from '@/theme';
import { guideTarget } from '@/services/guide';

// Same limits as the duaRequests rule in firestore.rules
const MAX_NAME_LENGTH = 100;
const MAX_TOPIC_LENGTH = 1000;

interface DuaRequestScreenProps {
    navigation: any;
    userId: string;
}

export const DuaRequestScreen: React.FC<DuaRequestScreenProps> = ({ navigation, userId }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const [targetUserName, setTargetUserName] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [requesterName, setRequesterName] = useState('');
    const [topic, setTopic] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isSuccess, setIsSuccess] = useState(false);

    useEffect(() => {
        const fetchTargetUser = async () => {
            try {
                const profileRef = doc(db, 'users', userId, 'profile', 'public');
                const profileDoc = await getDoc(profileRef);
                if (profileDoc.exists()) {
                    setTargetUserName(profileDoc.data().displayName);
                } else {
                    setTargetUserName(t('duaRequestScreen.unknownUser'));
                }
            } catch (error) {
                console.error('Error fetching target user:', error);
                setTargetUserName(t('duaRequestScreen.unknownUser'));
            } finally {
                setLoading(false);
            }
        };


        void fetchTargetUser();
    }, [userId, t]);

    const handleSubmit = async () => {
        if (!requesterName.trim() || !topic.trim()) {
            Alert.alert(t('duaRequestScreen.errorTitle'), t('duaRequestScreen.fillAllFields'));
            return;
        }

        setIsSubmitting(true);
        try {
            const requestRef = doc(collection(db, 'users', userId, 'duaRequests'));
            await createWithQuota('dua', auth.currentUser?.uid, requestRef, {
                requesterName: requesterName.trim(),
                topic: topic.trim(),
                status: 'pending',
                createdAt: Date.now(),
            }, { sharedId: userId, stepId: `${userId}/${requestRef.id}` });
            setIsSuccess(true);
        } catch (error: any) {
            console.error('Error submitting dua request:', error);
            Alert.alert(t('duaRequestScreen.errorTitle'), t(error?.message === 'limit' ? 'duaRequestScreen.limitError' : 'duaRequestScreen.submitError'));
        } finally {
            setIsSubmitting(false);
        }
    };

    const styles = useThemedStyles(createStyles);

    // Turkish puts the name first ("X isimli kullanıcıya..."), English in the middle and ends with a bare "."
    const sendingToPrefix = t('duaRequestScreen.sendingToPrefix');
    const sendingToSuffix = t('duaRequestScreen.sendingToSuffix');

    if (loading) {
        return (
            <SafeAreaView edges={['left', 'right']} style={common.container}>
                <LoadingView />
            </SafeAreaView>
        );
    }

    if (isSuccess) {
        return (
            <SafeAreaView edges={['left', 'right']} style={common.container}>
                <View style={common.emptyState}>
                    <Text style={styles.successIcon}>✅</Text>
                    <Text style={[common.titleLarge, common.mbMd]}>{t('duaRequestScreen.successTitle')}</Text>
                    <Text style={styles.successText}>
                        {t('duaRequestScreen.successMessage', { name: targetUserName })}
                    </Text>
                    <AppButton
                        title={t('duaRequestScreen.backHome')}
                        onPress={() => navigation.navigate('Main')}
                        variant="primary"
                        size="large"
                    />
                </View>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('screenTitles.duaRequest')}
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />
            <ScrollView style={common.content} keyboardShouldPersistTaps="handled">
                <View style={styles.card}>
                    <Text style={styles.infoText}>
                        {sendingToPrefix ? `${sendingToPrefix} ` : ''}
                        <Text style={common.textAccent}>{targetUserName}</Text>
                        {/^[.,!?;:]/.test(sendingToSuffix) ? sendingToSuffix : ` ${sendingToSuffix}`}
                    </Text>

                    <View style={common.mbLg}>
                        <Text style={[common.sectionLabel, common.mbXs]}>{t('duaRequestScreen.nameLabel')}</Text>
                        <TextInput
                            style={styles.input}
                            placeholder={t('duaRequestScreen.namePlaceholder')}
                            placeholderTextColor={theme.textSecondary}
                            value={requesterName}
                            maxLength={MAX_NAME_LENGTH}
                            onChangeText={setRequesterName}
                        />
                    </View>

                    <View ref={guideTarget('dua-request-topic')} collapsable={false} style={common.mbLg}>
                        <Text style={[common.sectionLabel, common.mbXs]}>{t('duaRequestScreen.topicLabel')}</Text>
                        <TextInput
                            style={[styles.input, styles.textArea]}
                            placeholder={t('duaRequestScreen.topicPlaceholder')}
                            placeholderTextColor={theme.textSecondary}
                            multiline
                            numberOfLines={4}
                            value={topic}
                            maxLength={MAX_TOPIC_LENGTH}
                            onChangeText={setTopic}
                        />
                    </View>

                    <AppButton
                        title={t('duaRequestScreen.submit')}
                        onPress={handleSubmit}
                        variant="primary"
                        size="large"
                        loading={isSubmitting}
                        disabled={isSubmitting}
                        style={styles.submitButton}
                    />
                </View>

                <Text style={styles.footerText}>
                    {t('duaRequestScreen.footer')}
                </Text>
            </ScrollView>
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => {

    return StyleSheet.create({
        card: {
            ...common.infoCard,
            marginTop: SPACING.md,
            backgroundColor: theme.surface,
        },
        infoText: {
            ...common.text,
            marginBottom: SPACING.xl,
            textAlign: 'center',
            lineHeight: 24,
        },
        input: {
            ...common.input,
            backgroundColor: theme.background,
            marginBottom: 0,
            fontSize: FONT_SIZES.medium,
        },
        textArea: {
            height: 120,
            textAlignVertical: 'top',
        },
        submitButton: {
            marginTop: SPACING.md,
        },
        footerText: {
            ...common.footerText,
            marginTop: SPACING.xl,
        },
        successIcon: {
            fontSize: 64,
            marginBottom: SPACING.lg,
        },
        successText: {
            ...common.subtitle,
            textAlign: 'center',
            lineHeight: 24,
            marginBottom: SPACING.xl,
        },
    });
};
