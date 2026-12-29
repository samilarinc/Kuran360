import React from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { LoadingView } from '@/components/LoadingView';
import { RuledChoice } from '@/components/RuledChoice';
import { ScrollView } from '@/components/Scrollable';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { MENU_TOOLS, MenuToolId, TOOL_GROUPS } from '@/data/menuTools';
import { useRole } from '@/hooks/useRole';
import { useTestingTools } from '@/hooks/useTestingTools';
import { parentTool, setToolTesting } from '@/services/toolAccess';
import { SPACING } from '@/theme';

/** Owner only: which menu tools are open to everyone and which are kept for testers */
export const MenuToolsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    const { loading } = useAuth();
    const { isOwner } = useRole();
    const { testing } = useTestingTools();

    const choose = (id: MenuToolId, inTesting: boolean) => {
        if (testing.has(id) === inTesting) return;
        setToolTesting(id, inTesting).catch(error => {
            console.error('Error saving the tools in testing:', error);
            Alert.alert(t('screenTitles.menuTools'), t('testing.saveError'));
        });
    };

    // Single duas go with the Duas page, and the parts of a tool in testing are hidden with it
    const groups = TOOL_GROUPS.map(group => ({
        ...group,
        tools: group.tools.filter(id => {
            const parent = parentTool(id);
            return parent !== 'duas' && !(parent && testing.has(parent));
        }),
    }));

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('screenTitles.menuTools')}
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
                <ScrollView style={common.flex1} contentContainerStyle={common.listContent}>
                    {groups.map(group => (
                        <View key={group.id} style={common.mbLg}>
                            <Text style={common.groupLabel}>{t(group.titleKey)}</Text>
                            <View style={common.groupCard}>
                                {group.tools.map((id, index) => {
                                    const { Icon, titleKey } = MENU_TOOLS[id];
                                    const inTesting = testing.has(id);
                                    return (
                                        <View key={id} style={[common.listRow, index > 0 && common.listRowDivider]}>
                                            <Icon size={20} color={inTesting ? theme.accent : theme.iconPrimary} />
                                            <Text style={[common.text, common.flex1]}>{t(titleKey)}</Text>
                                            <View style={styles.choices}>
                                                <RuledChoice label={t('menuTools.open')} selected={!inTesting} onPress={() => choose(id, false)} />
                                                <RuledChoice label={t('menuTools.testing')} selected={inTesting} onPress={() => choose(id, true)} />
                                            </View>
                                        </View>
                                    );
                                })}
                            </View>
                        </View>
                    ))}
                </ScrollView>
            )}
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    choices: { flexDirection: 'row', gap: SPACING.md },
});
