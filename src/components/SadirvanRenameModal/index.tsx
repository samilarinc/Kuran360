import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppButton } from '@/components/AppButton';
import { useTheme } from '@/contexts/ThemeContext';
import { MAX_NAME_LENGTH } from '@/services/sadirvan';

interface SadirvanRenameModalProps {
    visible: boolean;
    name: string;
    saving: boolean;
    onClose: () => void;
    onSave: (name: string) => void;
}

/** Changes a şadırvan's name: the current one filled in, saved when it is not empty */
export const SadirvanRenameModal: React.FC<SadirvanRenameModalProps> = ({ visible, name, saving, onClose, onSave }) => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    const [value, setValue] = useState(name);

    useEffect(() => {
        if (visible) setValue(name);
    }, [visible, name]);

    const canSave = value.trim().length > 0 && value.trim() !== name && !saving;

    return (
        <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
            <KeyboardAvoidingView style={common.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <View style={[common.modalContent, styles.box]}>
                    <Text style={common.modalTitle}>{t('sadirvan.rename')}</Text>
                    <TextInput
                        style={common.input}
                        value={value}
                        onChangeText={setValue}
                        maxLength={MAX_NAME_LENGTH}
                        placeholder={t('sadirvan.namePlaceholder')}
                        placeholderTextColor={theme.textSecondary}
                        selectionColor={theme.primary}
                        accessibilityLabel={t('sadirvan.name')}
                        autoFocus
                        returnKeyType="done"
                        onSubmitEditing={() => canSave && onSave(value)}
                    />
                    <View style={common.modalButtonsRow}>
                        <AppButton title={t('sadirvan.cancel')} onPress={onClose} variant="outline" />
                        <AppButton title={t('sadirvan.save')} onPress={() => onSave(value)} disabled={!canSave} loading={saving} />
                    </View>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
};

const styles = StyleSheet.create({
    box: {
        width: '100%',
        maxWidth: 400,
    },
});
