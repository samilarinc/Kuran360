import React, { useEffect, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppButton } from '@/components/AppButton';
import { PaperSheet } from '@/components/PaperSheet';
import { RuledChoiceStrip } from '@/components/RuledChoiceStrip';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { RADIUS, Theme, TOUCH } from '@/theme';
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
    const { theme } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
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
        <PaperSheet
            visible={visible}
            title={t(dua ? 'duaListScreen.editDua' : 'duaListScreen.addDua')}
            onClose={onClose}
            actions={(
                <>
                    {!!dua && (
                        <AppButton title={t('common.delete')} onPress={onDelete} variant="ghost" style={[styles.button, styles.delete]} textStyle={{ color: theme.error }} />
                    )}
                    <AppButton title={t('duaListScreen.giveUp')} onPress={onClose} variant="ghost" style={styles.button} />
                    <AppButton title={t(dua ? 'noteSheet.save' : 'duaListScreen.add')} onPress={save} disabled={!canSave} style={styles.button} />
                </>
            )}
        >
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
                    align="start"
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
        </PaperSheet>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    people: {
        flexDirection: 'row',
    },
    field: {
        ...common.input,
        borderRadius: RADIUS.sm,
        backgroundColor: theme.cardBackground,
    },
    topic: {
        minHeight: 88,
        maxHeight: 180,
        textAlignVertical: 'top',
    },
    button: {
        minHeight: TOUCH.min,
        borderRadius: RADIUS.md,
    },
    delete: {
        marginRight: 'auto',
    },
});
