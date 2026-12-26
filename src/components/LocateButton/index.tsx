import React, { useState } from 'react';
import { View, Text, Pressable, ActivityIndicator, Linking, Platform, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { LocateFixed, LocateOff } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';

const SIZE = 44;

interface LocateButtonProps {
    /** Looks for the current position and moves the map there; resolves false when no fix came (no permission) */
    onLocate: () => Promise<boolean>;
    /** Where the button floats over the map (position: absolute with its offsets) */
    style?: StyleProp<ViewStyle>;
}

/** Round "go to my location" button over a map: idle, searching, or without permission (then it opens the settings on native) */
export const LocateButton: React.FC<LocateButtonProps> = ({ onLocate, style }) => {
    const { t } = useTranslation();
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const [state, setState] = useState<'idle' | 'searching' | 'denied'>('idle');
    const [hovered, setHovered] = useState(false);

    const press = async () => {
        if (state === 'searching') return;
        if (state === 'denied' && Platform.OS !== 'web') {
            void Linking.openSettings();
            return;
        }
        setState('searching');
        const found = await onLocate().catch(() => false);
        setState(found ? 'idle' : 'denied');
    };
    const status = state === 'searching' ? t('sadirvan.locating') : state === 'denied' ? t('sadirvan.locationDenied') : t('sadirvan.myLocation');

    return (
        <View style={[styles.wrap, style]} pointerEvents="box-none">
            {hovered && (
                <View style={styles.label} pointerEvents="none">
                    <Text style={styles.labelText}>{status}</Text>
                </View>
            )}
            <Pressable
                style={[styles.button, state !== 'idle' && styles.buttonOff]}
                onPress={press}
                onHoverIn={() => setHovered(true)}
                onHoverOut={() => setHovered(false)}
                accessibilityRole="button"
                accessibilityLabel={status}
                accessibilityState={{ disabled: state === 'searching' || (state === 'denied' && Platform.OS === 'web'), busy: state === 'searching' }}
            >
                {state === 'searching'
                    ? <ActivityIndicator size="small" color={theme.textSecondary} />
                    : state === 'denied'
                        ? <LocateOff size={20} color={theme.textSecondary} />
                        : <LocateFixed size={20} color={theme.primary} />}
            </Pressable>
        </View>
    );
};

const createStyles = (theme: Theme) =>
    StyleSheet.create({
        wrap: {
            position: 'absolute',
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.sm,
        },
        button: {
            width: SIZE,
            height: SIZE,
            borderRadius: SIZE / 2,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.cardBackground,
            borderWidth: 1,
            borderColor: theme.border,
        },
        buttonOff: {
            opacity: 0.7,
        },
        // Hover status beside the button (web)
        label: {
            paddingHorizontal: SPACING.sm,
            paddingVertical: 4,
            borderRadius: RADIUS.sm,
            backgroundColor: theme.cardBackground,
            borderWidth: 1,
            borderColor: theme.border,
        },
        labelText: {
            fontSize: FONT_SIZES.small,
            color: theme.text,
        },
    });
