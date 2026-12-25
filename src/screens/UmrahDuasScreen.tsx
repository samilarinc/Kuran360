import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, ChevronUp } from 'lucide-react-native';
import { AppHeader } from '@/components/AppHeader';
import { UmrahDuaText } from '@/components/UmrahDuaText';
import { UMRAH_DUAS } from '@/data/umrahDuas';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { FONT_SIZES, SPACING, Theme, RADIUS } from '@/theme';

interface UmrahDuasScreenProps {
    onNavigate: () => void;
    navigation: any;
}

export const UmrahDuasScreen: React.FC<UmrahDuasScreenProps> = ({ onNavigate, navigation }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
    const [expandedDua, setExpandedDua] = useState<string | null>(null);

    const toggleCategory = (categoryId: string) => {
        setExpandedCategory(expandedCategory === categoryId ? null : categoryId);
    };

    const toggleDua = (duaId: string) => {
        setExpandedDua(expandedDua === duaId ? null : duaId);
    };

    const styles = useThemedStyles(createStyles);

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('screenTitles.umrahDuas')}
                showBackButton={true}
                onBackPress={onNavigate}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />
            <ScrollView style={common.content}>
                {UMRAH_DUAS.map(category => (
                    <View key={category.id} style={common.mbMd}>
                        <TouchableOpacity
                            style={[common.sectionCardCompact, common.rowBetween]}
                            onPress={() => toggleCategory(category.id)}
                            accessibilityRole="button"
                            accessibilityState={{ expanded: expandedCategory === category.id }}
                        >
                            <View style={[common.row, common.flex1]}>
                                <Text style={styles.categoryTitle}>
                                    {t(`umrahDuasScreen.categories.${category.id}`)}
                                </Text>
                                <Text style={common.smallText}>
                                    ({category.duas.length})
                                </Text>
                            </View>
                            {expandedCategory === category.id
                                ? <ChevronDown size={20} color={theme.textSecondary} />
                                : <ChevronRight size={20} color={theme.textSecondary} />}
                        </TouchableOpacity>

                        {expandedCategory === category.id && (
                            <View style={styles.duasContainer}>
                                {category.duas.map(dua => (
                                    <View key={dua.id} style={styles.duaItem}>
                                        <TouchableOpacity
                                            style={[common.rowBetween, common.pMd, common.gapSm]}
                                            onPress={() => toggleDua(dua.id)}
                                            accessibilityRole="button"
                                            accessibilityState={{ expanded: expandedDua === dua.id }}
                                        >
                                            <Text style={[common.textAccent, common.flex1]}>
                                                {t(`umrahDuasScreen.duas.${dua.id}.title`)}
                                            </Text>
                                            {expandedDua === dua.id
                                                ? <ChevronUp size={18} color={theme.textSecondary} />
                                                : <ChevronDown size={18} color={theme.textSecondary} />}
                                        </TouchableOpacity>

                                        {expandedDua === dua.id && (
                                            <View style={styles.duaContent}>
                                                <UmrahDuaText dua={dua} />
                                            </View>
                                        )}
                                    </View>
                                ))}
                            </View>
                        )}
                    </View>
                ))}
            </ScrollView>
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme) => {
    return StyleSheet.create({
    categoryTitle: {
        fontSize: FONT_SIZES.large,
        fontWeight: 'bold',
        flexShrink: 1,
        marginRight: SPACING.xs,
        color: theme.text,
    },
    duasContainer: {
        marginTop: SPACING.sm,
        borderRadius: RADIUS.md,
        overflow: 'hidden',
        backgroundColor: theme.surface,
    },
    duaItem: {
        borderBottomWidth: 1,
        borderBottomColor: theme.border,
    },
    duaContent: {
        padding: SPACING.md,
        paddingTop: 0,
    },
    });
};
