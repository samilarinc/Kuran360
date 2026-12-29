import React, { useRef, useState } from 'react';
import { View, Text, TouchableOpacity, Pressable, Modal, StyleProp, ViewStyle, StyleSheet, useWindowDimensions } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { Check, ChevronDown } from 'lucide-react-native';
import { SHADOW } from '@msarinc/ui';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { FONT_SIZES, RADIUS, SPACING, Theme, TOUCH } from '@/theme';

export interface SelectBoxOption<T extends string> {
    value: T;
    label: string;
    /** Shown faintly at the end of the option, e.g. a count */
    note?: string;
}

interface SelectBoxProps<T extends string> {
    options: SelectBoxOption<T>[];
    value: T;
    onChange: (value: T) => void;
    style?: StyleProp<ViewStyle>;
    /** text: only words and a chevron, set strong once the choice differs from the first option; its menu is wider than the field */
    variant?: 'field' | 'text';
    /** Shown in the field in place of the chosen option's label */
    fieldLabel?: string;
    /** The chosen option was picked again */
    onReselect?: () => void;
    accessibilityLabel?: string;
}

// The menu opens below the field, or above it when the field sits near the bottom of the screen
type Anchor = { x: number; width: number; top?: number; bottom?: number; maxHeight: number };

const MENU_GAP = 4;
// Below this much room under the field, the menu opens upward if there is more room above
const MIN_MENU_ROOM = 240;
const TEXT_MENU_WIDTH = 240;

/**
 * A field showing the chosen option. Tapping it floats the options in a menu right below it (above it near the
 * bottom of the screen), over the page, so nothing below moves; tapping outside closes it.
 */
export const SelectBox = <T extends string>({
    options, value, onChange, style, variant = 'field', fieldLabel, onReselect, accessibilityLabel,
}: SelectBoxProps<T>) => {
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { width: windowWidth, height: windowHeight } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const fieldRef = useRef<View>(null);
    const [anchor, setAnchor] = useState<Anchor | null>(null);
    const selected = options.find(option => option.value === value);
    const isText = variant === 'text';
    const label = fieldLabel ?? selected?.label ?? '';

    const open = () =>
        fieldRef.current?.measureInWindow((fieldX, y, fieldWidth, height) => {
            const width = isText ? Math.max(fieldWidth, TEXT_MENU_WIDTH) : fieldWidth;
            const x = isText ? Math.max(SPACING.md, Math.min(fieldX, windowWidth - width - SPACING.md)) : fieldX;
            const below = y + height + MENU_GAP;
            const roomBelow = windowHeight - below - SPACING.lg;
            const roomAbove = y - MENU_GAP - SPACING.lg - insets.top;
            setAnchor(roomBelow < MIN_MENU_ROOM && roomAbove > roomBelow
                ? { x, width, bottom: windowHeight - y + MENU_GAP, maxHeight: roomAbove }
                : { x, width, top: below, maxHeight: roomBelow });
        });
    const close = () => setAnchor(null);

    return (
        <View style={style}>
            <TouchableOpacity
                ref={fieldRef}
                style={isText ? styles.textField : styles.field}
                onPress={open}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={accessibilityLabel && `${accessibilityLabel}: ${label}`}
            >
                <Text
                    style={isText
                        ? [styles.textFieldText, value !== options[0]?.value && styles.textFieldChanged]
                        : [styles.fieldText, common.flex1]}
                    numberOfLines={1}
                >
                    {label}
                </Text>
                <ChevronDown size={isText ? 16 : 18} color={isText ? theme.accent : theme.textSecondary} />
            </TouchableOpacity>

            <Modal visible={!!anchor} transparent animationType="fade" onRequestClose={close}>
                <Pressable style={StyleSheet.absoluteFill} onPress={close} />
                {anchor && (
                    <View style={[styles.menu, { top: anchor.top, bottom: anchor.bottom, left: anchor.x, width: anchor.width, maxHeight: anchor.maxHeight }]}>
                        <ScrollView bounces={false}>
                            {options.map(option => {
                                const isSelected = option.value === value;
                                return (
                                    <TouchableOpacity
                                        key={option.value}
                                        style={[styles.option, isSelected && styles.optionSelected]}
                                        onPress={() => {
                                            close();
                                            if (!isSelected) onChange(option.value);
                                            else onReselect?.();
                                        }}
                                        activeOpacity={0.7}
                                    >
                                        <Text style={[styles.optionText, isSelected && styles.optionTextSelected]} numberOfLines={1}>
                                            {option.label}
                                        </Text>
                                        {!!option.note && <Text style={common.smallText}>{option.note}</Text>}
                                        {isSelected && <Check size={16} color={theme.primary} />}
                                    </TouchableOpacity>
                                );
                            })}
                        </ScrollView>
                    </View>
                )}
            </Modal>
        </View>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    field: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        backgroundColor: theme.cardBackground,
        borderWidth: 1,
        borderColor: theme.border,
        borderRadius: RADIUS.sm,
        paddingHorizontal: SPACING.md,
        paddingVertical: SPACING.sm,
    },
    fieldText: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        color: theme.text,
    },
    textField: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.xs,
        minHeight: TOUCH.min,
    },
    textFieldText: {
        flexShrink: 1,
        fontSize: 14,
        color: theme.textSecondary,
    },
    textFieldChanged: {
        fontWeight: '600',
        color: theme.text,
    },
    menu: {
        position: 'absolute',
        backgroundColor: theme.cardBackground,
        borderWidth: 1,
        borderColor: theme.border,
        borderRadius: RADIUS.sm,
        paddingVertical: SPACING.xs,
        overflow: 'hidden',
        ...SHADOW.md,
    },
    option: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        paddingHorizontal: SPACING.md,
        paddingVertical: SPACING.sm,
    },
    optionSelected: {
        backgroundColor: theme.primary + '12',
    },
    optionText: {
        flex: 1,
        fontSize: FONT_SIZES.medium,
        color: theme.text,
    },
    optionTextSelected: {
        color: theme.primary,
        fontWeight: '600',
    },
});
