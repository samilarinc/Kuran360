import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { type LucideIcon } from 'lucide-react-native';
import { useTheme } from '@/contexts/ThemeContext';

interface ChoiceWordProps {
    label: string;
    selected: boolean;
    onPress: () => void;
    icon?: LucideIcon;
    /** radio: one of a row (the row is a radiogroup); checkbox and switch: on or off by itself */
    role?: 'radio' | 'checkbox' | 'switch';
    disabled?: boolean;
}

/** A plain word to choose, with a gilded rule under it while chosen; rows of them use common.choices */
export const ChoiceWord: React.FC<ChoiceWordProps> = ({ label, selected, onPress, icon: Icon, role = 'radio', disabled }) => {
    const { theme, common } = useTheme();
    return (
        <TouchableOpacity
            style={[common.choice, disabled && common.disabled]}
            onPress={onPress}
            disabled={disabled}
            activeOpacity={0.6}
            accessibilityRole={role}
            accessibilityState={{ checked: selected, disabled }}
            aria-checked={selected}
        >
            {Icon && <Icon size={16} color={selected ? theme.accent : theme.textSecondary} />}
            <Text style={[common.choiceText, selected && common.choiceTextChosen]}>{label}</Text>
            {selected && <View style={common.choiceRule} />}
        </TouchableOpacity>
    );
};
