import React, { useEffect, useState } from 'react';
import { Alert, AlertButton, Modal, Platform, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';

/**
 * In-app dialogs for web. React Native Web's Alert.alert does nothing, so on web it is pointed at this dialog
 * (installWebAlert) and every Alert.alert in the app shows the same modal instead of nothing or the browser's box.
 * Native keeps the system alert.
 */
interface DialogState {
    title: string;
    message?: string;
    buttons: AlertButton[];
}

let show: ((dialog: DialogState) => void) | null = null;
const queue: DialogState[] = [];

const showDialog = (title: string, message?: string, buttons?: AlertButton[]) => {
    const dialog = { title, message, buttons: buttons?.length ? buttons : [{ text: '' }] };
    if (show) show(dialog);
    else queue.push(dialog);
};

export const installWebAlert = () => {
    if (Platform.OS !== 'web') return;
    Alert.alert = showDialog as typeof Alert.alert;
};

/** Mounted once at the app's root; shows one dialog at a time, the rest wait their turn */
export const DialogHost: React.FC = () => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const [dialogs, setDialogs] = useState<DialogState[]>([]);

    useEffect(() => {
        show = dialog => setDialogs(list => [...list, dialog]);
        if (queue.length) setDialogs(list => [...list, ...queue.splice(0)]);
        return () => { show = null; };
    }, []);

    const dialog = dialogs[0];
    const close = (button?: AlertButton) => {
        setDialogs(list => list.slice(1));
        button?.onPress?.();
    };
    if (!dialog) return null;

    const cancel = dialog.buttons.find(b => b.style === 'cancel');
    const hasDanger = dialog.buttons.some(b => b.style === 'destructive');
    return (
        <Modal visible transparent animationType="fade" onRequestClose={() => close(cancel)}>
            <View style={common.modalOverlay}>
                <Pressable style={StyleSheet.absoluteFill} onPress={() => close(cancel)} accessibilityLabel={cancel?.text || t('common.close')} />
                <View style={[common.modalContent, styles.box]} accessibilityRole="alert">
                    <Text style={common.modalTitle}>{dialog.title}</Text>
                    {!!dialog.message && <Text style={[common.text, styles.message]}>{dialog.message}</Text>}
                    <View style={[common.modalButtonsRow, styles.buttons]}>
                        {dialog.buttons.map((button, i) => {
                            const danger = button.style === 'destructive';
                            // When something would be lost, the safe way out is the inviting one and the destructive
                            // button stays quiet in red outline; otherwise the action leads and cancel is outlined
                            const primary = hasDanger ? button.style === 'cancel' : button.style !== 'cancel';
                            return (
                                <TouchableOpacity
                                    key={i}
                                    style={[common.button, primary ? common.buttonPrimary : common.buttonOutline, danger && { borderColor: theme.error }]}
                                    onPress={() => close(button)}
                                    accessibilityRole="button"
                                >
                                    <Text style={[primary ? common.buttonTextPrimary : common.buttonTextOutline, danger && { color: theme.error }]}>
                                        {button.text || t('common.ok')}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                </View>
            </View>
        </Modal>
    );
};

const styles = StyleSheet.create({
    box: {
        width: '100%',
        maxWidth: 400,
    },
    message: {
        lineHeight: 22,
    },
    buttons: {
        flexWrap: 'wrap',
    },
});
