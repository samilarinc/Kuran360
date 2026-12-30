import React from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { RuledChoice } from '@/components/RuledChoice';
import { guideTarget } from '@/services/guide';
import { useTheme } from '@/contexts/ThemeContext';
import { MENU_TOOLS, MenuToolId, TOOL_GROUPS } from '@/data/menuTools';
import { useTestingTools } from '@/hooks/useTestingTools';
import { parentTool, setToolTesting } from '@/services/toolAccess';
import { SPACING } from '@/theme';

/** For the owner: which menu tools are open to everyone and which are kept for testers */
export const ToolAccessList: React.FC = () => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    const { testing } = useTestingTools();

    const choose = (id: MenuToolId, inTesting: boolean) => {
        if (testing.has(id) === inTesting) return;
        setToolTesting(id, inTesting).catch(error => {
            console.error('Error saving the tools in testing:', error);
            Alert.alert(t('screenTitles.testing'), t('testing.saveError'));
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
        <>
            {groups.map((group, groupIndex) => (
                <View
                    key={group.id}
                    ref={groupIndex === 0 ? guideTarget('testing-tools') : undefined}
                    collapsable={groupIndex === 0 ? false : undefined}
                    style={common.mbLg}
                >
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
                                        <RuledChoice label={t('testing.toolOpen')} selected={!inTesting} onPress={() => choose(id, false)} />
                                        <RuledChoice label={t('testing.toolTesting')} selected={inTesting} onPress={() => choose(id, true)} />
                                    </View>
                                </View>
                            );
                        })}
                    </View>
                </View>
            ))}
        </>
    );
};

const styles = StyleSheet.create({
    choices: { flexDirection: 'row', gap: SPACING.md },
});
