import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton } from '@/components/AppButton';
import { RuledChoiceStrip } from '@/components/RuledChoiceStrip';
import { SlidingModal } from '@/components/SlidingModal';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { RADIUS, SPACING, Theme } from '@/theme';
import type { DuaItem } from '@/types';
import { DUA_NAME_MAX, DUA_TOPIC_MAX } from '@/utils/duaList';

export type DuaDraft = Pick<DuaItem, 'person' | 'topic' | 'isPersonal'>;

interface DuaSheetProps {
    visible: boolean;
    /** The dua to edit, `person` as its group is named; without it the sheet adds a new one */
    dua?: DuaDraft;
    /** The people already on the list */
    people: string[];
    onSave: (draft: DuaDraft) => void;
    onDelete: () => void;
    onClose: () => void;
}

const MYSELF = 'myself';
const SOMEONE_NEW = 'new';
// The names are the user's own words, so they are told apart from the two fixed choices
const personChoice = (name: string) => `person:${name}`;

const choiceOf = (dua: DuaDraft | undefined, people: string[]) => {
    if (!dua || dua.isPersonal) return MYSELF;
    return people.includes(dua.person) ? personChoice(dua.person) : SOMEONE_NEW;
};

/** Bottom sheet for one dua of the list: who it is for and what it asks */
export const DuaSheet: React.FC<DuaSheetProps> = ({ visible, dua, people, onSave, onDelete, onClose }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const insets = useSafeAreaInsets();
    const [choice, setChoice] = useState(MYSELF);
    const [name, setName] = useState('');
    const [topic, setTopic] = useState('');

    useEffect(() => {
        if (!visible) return;
        setChoice(choiceOf(dua, people));
        setName('');
        setTopic(dua?.topic ?? '');
        // Only an opening starts over; a sync arriving meanwhile must not undo the typing
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [visible]);

    const isPersonal = choice === MYSELF;
    const typedName = choice === SOMEONE_NEW;
    const person = isPersonal ? '' : typedName ? name.trim() : people.find(p => personChoice(p) === choice) ?? '';
    const canSave = !!topic.trim() && (isPersonal || !!person);

    const save = () => {
        if (!canSave) return;
        onSave({ person, topic: topic.trim(), isPersonal });
        onClose();
    };

    return (
        <SlidingModal visible={visible} onRequestClose={onClose}>
            <KeyboardAvoidingView style={common.sheetOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('common.close')} />
                <View style={[common.sheetContainer, { paddingBottom: SPACING.lg + insets.bottom }]}>
                    <View style={common.sheetHandle} />
                    <View style={common.pickerHeader}>
                        <Text style={common.pickerHeaderTitle}>{t(dua ? 'duaListScreen.editDua' : 'duaListScreen.addDua')}</Text>
                        <TouchableOpacity onPress={onClose} style={common.pickerCloseButton} accessibilityLabel={t('common.close')}>
                            <Text style={common.pickerCloseButtonText}>✕</Text>
                        </TouchableOpacity>
                    </View>
                    <View style={styles.body}>
                        <View style={styles.people}>
                            <RuledChoiceStrip
                                options={[
                                    { value: MYSELF, label: t('duaListScreen.myself') },
                                    ...people.map(p => ({ value: personChoice(p), label: p })),
                                    { value: SOMEONE_NEW, label: t('duaListScreen.newName') },
                                ]}
                                value={choice}
                                onChange={setChoice}
                                accessibilityLabel={t('duaListScreen.forWhom')}
                            />
                        </View>
                        {typedName && (
                            <TextInput
                                style={styles.field}
                                value={name}
                                onChangeText={setName}
                                placeholder={t('duaListScreen.name')}
                                placeholderTextColor={theme.textSecondary}
                                maxLength={DUA_NAME_MAX}
                                autoFocus
                                accessibilityLabel={t('duaListScreen.name')}
                            />
                        )}
                        <TextInput
                            style={[styles.field, styles.topic]}
                            value={topic}
                            onChangeText={setTopic}
                            placeholder={t('duaListScreen.dua')}
                            placeholderTextColor={theme.textSecondary}
                            maxLength={DUA_TOPIC_MAX}
                            multiline
                            numberOfLines={3}
                            blurOnSubmit
                            returnKeyType="done"
                            onSubmitEditing={save}
                            accessibilityLabel={t('duaListScreen.dua')}
                        />
                        <View style={common.rowGap}>
                            {!!dua && <AppButton title={t('common.delete')} onPress={onDelete} variant="ghost" textStyle={{ color: theme.error }} />}
                            <AppButton title={t(dua ? 'noteSheet.save' : 'duaListScreen.add')} onPress={save} disabled={!canSave} style={common.flex1} />
                        </View>
                    </View>
                </View>
            </KeyboardAvoidingView>
        </SlidingModal>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    body: {
        gap: SPACING.md,
        padding: SPACING.md,
    },
    people: {
        flexDirection: 'row',
    },
    field: {
        ...common.input,
        borderRadius: RADIUS.sm,
        backgroundColor: theme.background,
    },
    topic: {
        minHeight: 88,
        maxHeight: 180,
        textAlignVertical: 'top',
    },
});
