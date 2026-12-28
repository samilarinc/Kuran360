import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Minus, Plus } from 'lucide-react-native';
import { CommonStyles, Theme, useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { FONT_SIZES, RADIUS, SPACING } from '@/theme';

const STEP_BUTTON_SIZE = 36;

interface VerseStepperProps {
    label: string;
    value: number;
    min: number;
    max: number;
    onChange: (value: number) => void;
}

/** A verse number with −/+ buttons; it can also be typed, and is clamped when typing ends. */
export const VerseStepper: React.FC<VerseStepperProps> = ({ label, value, min, max, onChange }) => {
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const [draft, setDraft] = useState(String(value));

    useEffect(() => setDraft(String(value)), [value]);

    // Taken over while typing: a tap on the sheet's button doesn't end the typing on phones
    const type = (text: string) => {
        const digits = text.replace(/[^0-9]/g, '');
        setDraft(digits);
        const typed = Number.parseInt(digits, 10);
        if (typed >= min && typed <= max && typed !== value) onChange(typed);
    };

    const commit = () => {
        const typed = Number.parseInt(draft, 10);
        const next = Number.isNaN(typed) ? value : Math.max(min, Math.min(max, typed));
        setDraft(String(next));
        if (next !== value) onChange(next);
    };

    return (
        <View style={styles.stepper}>
            <Text style={common.sectionLabel}>{label}</Text>
            <View style={styles.stepperRow}>
                <TouchableOpacity
                    style={[styles.stepButton, value <= min && common.disabled]}
                    onPress={() => onChange(value - 1)}
                    disabled={value <= min}
                    accessibilityLabel="-"
                >
                    <Minus size={18} color={theme.primary} />
                </TouchableOpacity>
                <TextInput
                    style={styles.stepInput}
                    value={draft}
                    onChangeText={type}
                    onBlur={commit}
                    onSubmitEditing={commit}
                    keyboardType="number-pad"
                    selectTextOnFocus
                    maxLength={3}
                    accessibilityLabel={label}
                />
                <TouchableOpacity
                    style={[styles.stepButton, value >= max && common.disabled]}
                    onPress={() => onChange(value + 1)}
                    disabled={value >= max}
                    accessibilityLabel="+"
                >
                    <Plus size={18} color={theme.primary} />
                </TouchableOpacity>
            </View>
        </View>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => {
    return StyleSheet.create({
        stepper: {
            // Grows to share the row in a range, but keeps its own height in the column (flex: 1 collapses it on Android)
            flexGrow: 1,
            alignItems: 'center',
            gap: SPACING.xs,
        },
        stepperRow: {
            ...common.row,
            gap: SPACING.sm,
        },
        stepButton: {
            width: STEP_BUTTON_SIZE,
            height: STEP_BUTTON_SIZE,
            borderRadius: STEP_BUTTON_SIZE / 2,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 1,
            borderColor: theme.primary,
        },
        stepInput: {
            width: 56,
            paddingVertical: SPACING.xs,
            borderRadius: RADIUS.sm,
            borderWidth: 1,
            borderColor: theme.border,
            backgroundColor: theme.background,
            color: theme.text,
            fontSize: FONT_SIZES.large,
            fontWeight: '600',
            textAlign: 'center',
        },
    });
};
