import React, { useState } from 'react';
import { RefreshControl, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AdminUsersList } from '@/components/AdminUsersList';
import { AppHeader } from '@/components/AppHeader';
import { LoadingView } from '@/components/LoadingView';
import { ScrollView } from '@/components/Scrollable';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useRole } from '@/hooks/useRole';

/** Owner only: every user, their roles and the requests to be a tester */
export const UsersScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    const { loading } = useAuth();
    const { isOwner } = useRole();
    const [refreshKey, setRefreshKey] = useState(0);

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('screenTitles.users')}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />
            {loading ? (
                <LoadingView />
            ) : !isOwner ? (
                <View style={common.emptyState}>
                    <Text style={common.emptyStateText}>{t('mosquesScreen.adminOnly')}</Text>
                </View>
            ) : (
                <ScrollView
                    keepPlace="visit"
                    style={common.flex1}
                    contentContainerStyle={common.listContent}
                    keyboardShouldPersistTaps="handled"
                    refreshControl={<RefreshControl refreshing={false} onRefresh={() => setRefreshKey(key => key + 1)} tintColor={theme.primary} />}
                >
                    <AdminUsersList navigation={navigation} refreshKey={refreshKey} />
                </ScrollView>
            )}
        </SafeAreaView>
    );
};
