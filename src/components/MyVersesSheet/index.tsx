import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check, ChevronRight } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { MemorizationSelection, SurahVersePickerModal } from '@/components/SurahVersePickerModal';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { getRangeLabel, isReadyPassage } from '@/data/myVersesPresets';
import { addMyVerses, renameMyVerses } from '@/services/myVerses';
import { MY_VERSES_NAME_MAX, MyVersesEntry } from '@/services/myVersesMerge';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';

interface MyVersesSheetProps {
    visible: boolean;
    /** The passage to rename; without it the sheet adds a new one */
    entry?: MyVersesEntry;
    onClose: () => void;
}

const FIRST_SELECTION: MemorizationSelection = { surahNumber: 1, scope: 'range', fromVerse: 1, toVerse: 7 };

/** Bottom sheet for one of the user's own passages: its verses and the name they give it. */
export const MyVersesSheet: React.FC<MyVersesSheetProps> = ({ visible, entry, onClose }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const insets = useSafeAreaInsets();
    const [selection, setSelection] = useState<MemorizationSelection | null>(null);
    const [name, setName] = useState('');
    const [pickerOpen, setPickerOpen] = useState(false);

    useEffect(() => {
        if (!visible) return;
        setSelection(null);
        setName(entry?.name ?? '');
        // Only an opening starts over; a sync arriving meanwhile must not undo the typing
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [visible]);

    const range = entry ?? (selection && { surah: selection.surahNumber, from: selection.fromVerse, to: selection.toVerse });
    const rangeLabel = range && getRangeLabel(t, range);

    // A ready passage is on the page already: adding it only makes sense under another name
    const canSave = !!range && (!!entry || !!name.trim() || !isReadyPassage(range));

    const save = () => {
        if (!range || !canSave) return;
        if (entry) void renameMyVerses(entry, name);
        else void addMyVerses(range, name);
        onClose();
    };

    return (
        <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
            <KeyboardAvoidingView style={common.sheetOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('verseActions.close')} />
                <View style={[common.sheetContainer, { paddingBottom: SPACING.lg + insets.bottom }]}>
                    <View style={common.sheetHandle} />
                    <View style={common.pickerHeader}>
                        <Text style={common.pickerHeaderTitle} numberOfLines={1}>{entry ? rangeLabel : t('myVerses.addOwn')}</Text>
                        <TouchableOpacity onPress={onClose} style={common.pickerCloseButton} accessibilityLabel={t('verseActions.close')}>
                            <Text style={common.pickerCloseButtonText}>✕</Text>
                        </TouchableOpacity>
                    </View>
                    <View style={styles.body}>
                        {!entry && (
                            <TouchableOpacity style={styles.field} onPress={() => setPickerOpen(true)} activeOpacity={0.7} accessibilityRole="button">
                                <Text style={[styles.fieldText, !range && styles.placeholder]}>{rangeLabel ?? t('myVerses.pickVerses')}</Text>
                                <ChevronRight size={18} color={theme.textSecondary} />
                            </TouchableOpacity>
                        )}
                        <TextInput
                            style={[styles.field, styles.fieldText]}
                            value={name}
                            onChangeText={setName}
                            placeholder={t('myVerses.name')}
                            placeholderTextColor={theme.textSecondary}
                            maxLength={MY_VERSES_NAME_MAX}
                            autoFocus={!!entry}
                            returnKeyType="done"
                            onSubmitEditing={save}
                            accessibilityLabel={t('myVerses.name')}
                        />
                        <AppButton title={t('noteSheet.save')} onPress={save} disabled={!canSave} />
                    </View>
                </View>
            </KeyboardAvoidingView>

            {/* Inside the sheet's own modal: iOS can't open a second one next to it */}
            <SurahVersePickerModal
                visible={pickerOpen}
                selection={selection ?? FIRST_SELECTION}
                onSelect={setSelection}
                onClose={() => setPickerOpen(false)}
                title={t('myVerses.pickVerses')}
                confirmTitle={t('myVerses.pick')}
                confirmIcon={<Check size={16} color={theme.headerText} />}
            />
        </Modal>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    body: {
        gap: SPACING.md,
        padding: SPACING.md,
    },
    field: {
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 48,
        paddingHorizontal: SPACING.md,
        borderWidth: 1,
        borderColor: theme.border,
        borderRadius: RADIUS.sm,
        backgroundColor: theme.background,
    },
    fieldText: {
        flexGrow: 1,
        flexShrink: 1,
        fontSize: FONT_SIZES.medium,
        color: theme.text,
    },
    placeholder: {
        color: theme.textSecondary,
    },
});
