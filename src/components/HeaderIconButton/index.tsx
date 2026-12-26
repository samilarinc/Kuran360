import React from 'react';
import { TouchableOpacity, StyleSheet } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { useTheme } from '@/contexts/ThemeContext';

const BUTTON_SIZE = 36;
// Dark icon on the accent (gold) fill, readable in every theme
const ACTIVE_ICON_COLOR = '#1F1F1F';

interface HeaderIconButtonProps {
    icon: LucideIcon;
    accessibilityLabel: string;
    onPress: () => void;
    /** A toggle that is on: filled with the accent color */
    active?: boolean;
    /** The web's right click menu, for a button that only opens a screen: `screenLinkProps` */
    linkProps?: object;
}

/**
 * Round header button with the same look as the theme/language toggles.
 * Whatever it opens (a modal) must be mounted outside HeaderMenu: on narrow screens these buttons
 * live inside the slide-down menu, and a modal mounted there doesn't receive touches.
 */
export const HeaderIconButton: React.FC<HeaderIconButtonProps> = ({ icon: Icon, accessibilityLabel, onPress, active, linkProps }) => {
    const { theme } = useTheme();

    return (
        <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            accessibilityState={active === undefined ? undefined : { selected: active }}
            onPress={onPress}
            {...linkProps}
            style={[styles.button, active
                ? { backgroundColor: theme.accent, borderColor: theme.accent }
                : { backgroundColor: theme.surface, borderColor: theme.border }]}
        >
            <Icon size={18} color={active ? ACTIVE_ICON_COLOR : theme.primary} />
        </TouchableOpacity>
    );
};

const styles = StyleSheet.create({
    button: {
        width: BUTTON_SIZE,
        height: BUTTON_SIZE,
        borderRadius: BUTTON_SIZE / 2,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
});
