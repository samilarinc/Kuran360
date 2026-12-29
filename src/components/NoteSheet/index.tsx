import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton } from '@/components/AppButton';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { FONT_SIZES, SPACING, Theme } from '@/theme';
import { NOTE_MAX_LENGTH, cleanNote } from '@/utils/bookmarks';
import { SlidingModal } from '@/components/SlidingModal';

interface NoteSheetProps {
    visible: boolean;
    /** The verse reference, e.g. "Bakara · 255" */
    title: string;
    /** The verse's current note, empty when it has none */
    initialNote?: string;
    onSave: (note: string) => void;
    /** Removes the note; the verse stays saved */
    onDelete: () => void;
    onClose: () => void;
}

// Characters left from which the counter shows
const COUNTER_FROM = 200;

/** Bottom sheet to write or edit a verse's note. Saving a note also saves (bookmarks) the verse. */
export const NoteSheet: React.FC<NoteSheetProps> = ({ visible, title, initialNote = '', onSave, onDelete, onClose }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const insets = useSafeAreaInsets();
    const [text, setText] = useState(initialNote);

    // Each opening starts from the stored note
    useEffect(() => {
        if (visible) setText(initialNote);
    }, [visible, initialNote]);

    const hasNote = !!initialNote;
    const cleaned = cleanNote(text);
    // An empty note can't be saved as new; emptying an existing one is the same as deleting it
    const canSave = cleaned !== cleanNote(initialNote) && (hasNote || !!cleaned);
    const left = NOTE_MAX_LENGTH - text.length;

    return (
        <SlidingModal visible={visible} onRequestClose={onClose}>
            <KeyboardAvoidingView style={common.sheetOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('noteSheet.cancel')} />
                <View style={[common.sheetContainer, { paddingBottom: SPACING.lg + insets.bottom }]}>
                    <View style={common.sheetHandle} />
                    <View style={common.pickerHeader}>
                        <Text style={common.pickerHeaderTitle} numberOfLines={1}>{title}</Text>
                        <TouchableOpacity onPress={onClose} style={common.pickerCloseButton} accessibilityLabel={t('noteSheet.cancel')}>
                            <Text style={common.pickerCloseButtonText}>✕</Text>
                        </TouchableOpacity>
                    </View>
                    <View style={styles.body}>
                        <TextInput
                            style={[common.input, styles.input]}
                            value={text}
                            onChangeText={setText}
                            placeholder={t('noteSheet.placeholder')}
                            placeholderTextColor={theme.textSecondary}
                            maxLength={NOTE_MAX_LENGTH}
                            multiline
                            autoFocus
                            textAlignVertical="top"
                            accessibilityLabel={t('noteSheet.label')}
                        />
                        {left <= COUNTER_FROM && (
                            <Text style={styles.counter}>{t('noteSheet.charactersLeft', { count: left })}</Text>
                        )}
                        <View style={styles.buttons}>
                            {hasNote && (
                                <AppButton title={t('noteSheet.delete')} variant="ghost" size="small" onPress={onDelete} textStyle={{ color: theme.error }} />
                            )}
                            <View style={common.flex1} />
                            <AppButton title={t('noteSheet.cancel')} variant="ghost" size="small" onPress={onClose} />
                            <AppButton title={t('noteSheet.save')} size="small" onPress={() => onSave(cleaned)} disabled={!canSave} />
                        </View>
                    </View>
                </View>
            </KeyboardAvoidingView>
        </SlidingModal>
    );
};

const createStyles = (theme: Theme, _common: CommonStyles) => StyleSheet.create({
    body: {
        paddingHorizontal: SPACING.md,
        paddingTop: SPACING.md,
    },
    input: {
        minHeight: 140,
        maxHeight: 280,
        fontSize: FONT_SIZES.medium,
        lineHeight: FONT_SIZES.medium * 1.45,
        marginBottom: SPACING.sm,
    },
    counter: {
        fontSize: FONT_SIZES.small,
        color: theme.textSecondary,
        textAlign: 'right',
        marginBottom: SPACING.sm,
    },
    buttons: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
    },
});
