import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react-native';
import { AppHeader } from '@/components/AppHeader';
import { MyVersesSheet } from '@/components/MyVersesSheet';
import { RubElHizb } from '@/components/RubElHizb';
import { RuledHeading } from '@/components/RuledHeading';
import { ScrollView } from '@/components/Scrollable';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { getPassageName, getRangeLabel, MY_VERSES_PRESETS } from '@/data/myVersesPresets';
import { passageToolId } from '@/data/menuTools';
import { useShortcutPin } from '@/hooks/useShortcutTools';
import { linkMenuProps } from '@/navigation/webLinks';
import { useMyVerses } from '@/services/myVerses';
import { myVersesId, VerseRange } from '@/services/myVersesMerge';
import { createStyles } from './MyVersesScreen.styles';
import { guideTarget } from '@/services/guide';

/** The well-known passages, and under them the user's own; each opens on its own page (MyVersesPassageScreen). */
export const MyVersesScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const own = useMyVerses();
    const { askPin } = useShortcutPin();
    const [adding, setAdding] = useState(false);

    const renderRow = (range: VerseRange & { name?: string }, index: number, guided = false) => {
        const name = getPassageName(t, range);
        const reference = getRangeLabel(t, range);
        return (
            <TouchableOpacity
                key={myVersesId(range)}
                ref={guided ? guideTarget('my-verses-preset') : undefined}
                style={[styles.row, index > 0 && common.listRowDivider]}
                onPress={() => navigation.navigate('MyVersesPassage', { surahNumber: range.surah, verseNumber: range.from, toVerse: range.to })}
                onLongPress={() => askPin(passageToolId(range), name ?? reference)}
                activeOpacity={0.6}
                {...linkMenuProps(`pin:${passageToolId(range)}`)}
            >
                <Text style={styles.name} numberOfLines={2}>{name ?? reference}</Text>
                {!!name && <Text style={common.smallText}>{reference}</Text>}
            </TouchableOpacity>
        );
    };

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('myVerses.title')}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />

            <ScrollView keepPlace="visit" contentContainerStyle={styles.list}>
                <RuledHeading title={t('myVerses.readyTitle')} />
                {MY_VERSES_PRESETS.map(({ surah, from, to }, index) => renderRow({ surah, from, to }, index, index === 0))}

                <RuledHeading title={t('myVerses.ownTitle')} />
                {own.length > 0 ? (
                    <>
                        {own.map((range, index) => renderRow(range, index))}
                        <TouchableOpacity ref={guideTarget('my-verses-add')} style={[styles.row, common.listRowDivider]} onPress={() => setAdding(true)} activeOpacity={0.6} accessibilityRole="button">
                            <Plus size={18} color={theme.iconPrimary} />
                            <Text style={styles.addRow}>{t('myVerses.addOwn')}</Text>
                        </TouchableOpacity>
                    </>
                ) : (
                    <TouchableOpacity ref={guideTarget('my-verses-add')} style={styles.frame} onPress={() => setAdding(true)} activeOpacity={0.7} accessibilityRole="button">
                        <View style={styles.frameInner}>
                            <View style={styles.frameMark}>
                                <RubElHizb size={64} color={theme.accent} fill={theme.cardBackground} />
                                <View style={styles.framePlus}>
                                    <Plus size={22} color={theme.accent} />
                                </View>
                            </View>
                            <Text style={styles.frameText}>{t('myVerses.addFirst')}</Text>
                        </View>
                    </TouchableOpacity>
                )}
            </ScrollView>

            <MyVersesSheet visible={adding} onClose={() => setAdding(false)} />
        </SafeAreaView>
    );
};
