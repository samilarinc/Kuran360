import React from 'react';
import { View, Text, TouchableOpacity, Modal, StyleSheet } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { SPACING, Theme, RADIUS } from '@/theme';

export interface CityOption {
    name: string;
    code: string;
}

interface CityPickerModalProps {
    visible: boolean;
    title: string;
    cities: CityOption[];
    onSelect: (city: CityOption) => void;
    onClose: () => void;
}

export const CityPickerModal: React.FC<CityPickerModalProps> = ({
    visible,
    title,
    cities,
    onSelect,
    onClose,
}) => {
    const { common } = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
            <TouchableOpacity style={common.modalOverlay} activeOpacity={1} onPress={onClose}>
                <View style={styles.modalContent}>
                    <Text style={[common.modalTitle, common.mbMd]}>{title}</Text>
                    <ScrollView style={styles.list}>
                    {cities.map((city) => (
                        <TouchableOpacity key={city.code} style={styles.modalOption} onPress={() => onSelect(city)}>
                            <Text style={[common.text, common.textCenter]}>{city.name}</Text>
                        </TouchableOpacity>
                    ))}
                    </ScrollView>
                </View>
            </TouchableOpacity>
        </Modal>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    modalContent: {
        width: '100%',
        maxWidth: 400,
        borderRadius: RADIUS.md,
        padding: SPACING.lg,
        maxHeight: '80%',
        backgroundColor: theme.surface,
    },
    list: {
        flexGrow: 0,
        flexShrink: 1,
    },
    modalOption: {
        padding: SPACING.md,
        borderBottomWidth: 1,
        borderBottomColor: theme.border,
    },
});
