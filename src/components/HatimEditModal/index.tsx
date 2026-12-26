import React from 'react';
import { View, Text, Modal, TextInput, TouchableOpacity, Platform, StyleSheet, KeyboardAvoidingView } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useTranslation } from 'react-i18next';
import { HATIM_DESCRIPTION_MAX, HATIM_TITLE_MAX } from '@/services/HatimService';
import { useTheme, CommonStyles, useThemedStyles } from '@/contexts/ThemeContext';
import { ModernSwitch } from '@/components/ModernSwitch';
import { SPACING, RADIUS, Theme } from '@/theme';
import { AppButton } from '@/components/AppButton';
import { dateKey } from '@/services/threeMonths';

interface HatimEditModalProps {
    visible: boolean;
    title: string;
    description: string;
    hasDeadline: boolean;
    deadline: Date | null;
    isPrivate: boolean;
    isLocked: boolean;
    isUpdating: boolean;
    showDatePicker: boolean;
    showTimePicker: boolean;
    onChangeTitle: (value: string) => void;
    onChangeDescription: (value: string) => void;
    onToggleHasDeadline: (value: boolean) => void;
    onChangeDeadline: (date: Date) => void;
    onTogglePrivate: (value: boolean) => void;
    onToggleLocked: (value: boolean) => void;
    onRequestDatePicker: () => void;
    onDateChange: (event: any, selectedDate?: Date) => void;
    onTimeChange: (event: any, selectedTime?: Date) => void;
    onClose: () => void;
    onUpdate: () => void;
    onDelete: () => void;
}

export const HatimEditModal: React.FC<HatimEditModalProps> = ({
    visible,
    title,
    description,
    hasDeadline,
    deadline,
    isPrivate,
    isLocked,
    isUpdating,
    showDatePicker,
    showTimePicker,
    onChangeTitle,
    onChangeDescription,
    onToggleHasDeadline,
    onChangeDeadline,
    onTogglePrivate,
    onToggleLocked,
    onRequestDatePicker,
    onDateChange,
    onTimeChange,
    onClose,
    onUpdate,
    onDelete,
}) => {
    const { theme, common } = useTheme();
    const { t, i18n } = useTranslation();
    const styles = useThemedStyles(createStyles);
    // The web date and hour pickers are plain DOM inputs, styled like the native inputs
    const webField = {
        padding: 12,
        borderRadius: RADIUS.md,
        border: `1px solid ${theme.border}`,
        backgroundColor: 'transparent',
        color: theme.text,
        outline: 'none',
        fontFamily: 'inherit',
        fontSize: '16px',
    };
    const webDateStyle = { ...webField, width: '100%', marginBottom: 8 };
    const webSelectStyle = { ...webField, flex: 1, appearance: 'auto' as const };

    return (
        <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
            {/* Three switches, the deadline and the keyboard don't fit a small phone: the form scrolls */}
            <KeyboardAvoidingView style={common.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <View style={[common.modalContent, styles.modalCard]}>
                    <ScrollView keyboardShouldPersistTaps="handled" bounces={false}>
                        <Text style={common.modalTitle}>{t('hatimDetailScreen.editTitle')}</Text>

                        <TextInput
                            style={common.input}
                            placeholder={t('hatimDetailScreen.titlePlaceholder')}
                            placeholderTextColor={theme.textSecondary}
                            value={title}
                            onChangeText={onChangeTitle}
                            maxLength={HATIM_TITLE_MAX}
                        />

                        <TextInput
                            style={[common.input, common.textArea]}
                            placeholder={t('hatimDetailScreen.descriptionPlaceholder')}
                            placeholderTextColor={theme.textSecondary}
                            value={description}
                            onChangeText={onChangeDescription}
                            maxLength={HATIM_DESCRIPTION_MAX}
                            multiline
                            numberOfLines={3}
                        />

                        <View style={common.toggleRow}>
                            <Text style={[styles.inputLabel, styles.inputLabelNoMarginTop]}>{t('hatimDetailScreen.setDeadline')}</Text>
                            <ModernSwitch
                                value={hasDeadline}
                                onValueChange={onToggleHasDeadline}
                                theme={theme}
                            />
                        </View>

                        <View style={common.toggleRow}>
                            <Text style={[styles.inputLabel, styles.inputLabelNoMarginTop]}>{t('hatimDetailScreen.privateHatim')}</Text>
                            <ModernSwitch
                                value={isPrivate}
                                onValueChange={onTogglePrivate}
                                theme={theme}
                            />
                        </View>

                        <View style={common.toggleRow}>
                            <Text style={[styles.inputLabel, styles.inputLabelNoMarginTop]}>{t('hatimDetailScreen.lockHatim')}</Text>
                            <ModernSwitch
                                value={isLocked}
                                onValueChange={onToggleLocked}
                                theme={theme}
                            />
                        </View>

                        {hasDeadline && (
                            <>
                                <Text style={styles.inputLabel}>{t('hatimDetailScreen.deadlineLabel')}</Text>

                                {Platform.OS === 'web' ? (
                                    <View style={common.mbMd}>
                                        <input
                                            type="date"
                                            style={webDateStyle}
                                            onChange={(e: any) => {
                                                const val = e.target.value;
                                                if (!val) return;
                                                const [y, m, d] = val.split('-').map(Number);
                                                const next = new Date(deadline || new Date());
                                                next.setFullYear(y, m - 1, d);
                                                onChangeDeadline(next);
                                            }}
                                            // The local day: toISOString's UTC date is a day early around midnight in Türkiye
                                            value={deadline ? dateKey(deadline) : ''}
                                            min={dateKey(new Date())}
                                        />
                                        <View style={common.row}>
                                            <select
                                                style={webSelectStyle}
                                                onChange={(e: any) => {
                                                    const h = Number.parseInt(e.target.value, 10);
                                                    const next = new Date(deadline || new Date());
                                                    next.setHours(h);
                                                    onChangeDeadline(next);
                                                }}
                                                value={deadline ? deadline.getHours() : 0}
                                            >
                                                {Array.from({ length: 24 }, (_, i) => (
                                                    <option key={i} value={i}>{i.toString().padStart(2, '0')}</option>
                                                ))}
                                            </select>
                                            <Text style={common.timeSeparator}>:</Text>
                                            <select
                                                style={webSelectStyle}
                                                onChange={(e: any) => {
                                                    const m = Number.parseInt(e.target.value, 10);
                                                    const next = new Date(deadline || new Date());
                                                    next.setMinutes(m);
                                                    onChangeDeadline(next);
                                                }}
                                                value={deadline ? deadline.getMinutes() : 0}
                                            >
                                                {Array.from({ length: 60 }, (_, i) => (
                                                    <option key={i} value={i}>{i.toString().padStart(2, '0')}</option>
                                                ))}
                                            </select>
                                        </View>
                                    </View>
                                ) : (
                                    <>
                                        <TouchableOpacity
                                            style={styles.editInputStyle}
                                            onPress={onRequestDatePicker}
                                        >
                                            <Text style={deadline ? common.text : common.subtitle}>
                                                {deadline
                                                    ? deadline.toLocaleString(i18n.language === 'en' ? 'en-US' : 'tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
                                                    : t('hatimDetailScreen.selectDateTime')}
                                            </Text>
                                        </TouchableOpacity>

                                        {showDatePicker && (
                                            <DateTimePicker
                                                value={deadline || new Date()}
                                                mode="date"
                                                display={Platform.OS === 'android' ? 'spinner' : 'default'}
                                                onChange={onDateChange}
                                                minimumDate={new Date()}
                                                is24Hour={true}
                                                locale={i18n.language === 'en' ? 'en-US' : 'tr-TR'}
                                            />
                                        )}

                                        {showTimePicker && (
                                            <DateTimePicker
                                                value={deadline || new Date()}
                                                mode="time"
                                                display={Platform.OS === 'android' ? 'spinner' : 'default'}
                                                onChange={onTimeChange}
                                                is24Hour={true}
                                                locale={i18n.language === 'en' ? 'en-US' : 'tr-TR'}
                                            />
                                        )}
                                    </>
                                )}
                            </>
                        )}

                        <View style={styles.modalButtons}>
                            <AppButton
                                title={t('hatimDetailScreen.delete')}
                                onPress={onDelete}
                                disabled={isUpdating}
                                variant="outline"
                                style={[common.button, { borderColor: theme.error, backgroundColor: theme.error + '15' }]}
                                textStyle={{ color: theme.error }}
                            />

                            <View style={[common.row, common.gapMd, styles.modalActions]}>
                                <AppButton
                                    title={t('hatimDetailScreen.cancel')}
                                    onPress={onClose}
                                    variant="secondary"
                                    style={[common.button, { backgroundColor: theme.border }]}
                                    textStyle={{ color: theme.text }}
                                />
                                <AppButton
                                    title={t('hatimDetailScreen.update')}
                                    onPress={onUpdate}
                                    loading={isUpdating}
                                    disabled={isUpdating}
                                    variant="primary"
                                    style={common.button}
                                />
                            </View>
                        </View>
                    </ScrollView>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => {

    return StyleSheet.create({
        inputLabel: {
            ...common.inputLabel,
            color: theme.textSecondary,
        },
        inputLabelNoMarginTop: {
            marginTop: 0,
        },
        editInputStyle: {
            ...common.input,
            minHeight: 50,
            justifyContent: 'center',
        },
        // Delete apart on the left; on a narrow phone Cancel/Update wrap under it, right-aligned
        modalButtons: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            gap: SPACING.md,
            marginTop: SPACING.lg,
        },
        modalActions: {
            marginLeft: 'auto',
        },
        modalCard: {
            maxHeight: '100%',
        },
    });
};
