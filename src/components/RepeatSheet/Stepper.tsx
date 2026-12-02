import React, { useEffect, useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Minus, Plus } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { createStyles } from './index.styles';

// Holding a button keeps stepping: first after this delay, then at this interval
const HOLD_DELAY_MS = 400;
const HOLD_INTERVAL_MS = 70;
// A press that stepped on touch-down within this time doesn't step again on release
const PRESS_IN_WINDOW_MS = 1000;

interface StepperProps {
    /** Shown between the buttons */
    value: string;
    /** Names the value for screen readers ("Başlangıç azalt") */
    label: string;
    onStep: (delta: number) => void;
    canDecrease: boolean;
    canIncrease: boolean;
}

/** − value + with large round buttons; press and hold to step quickly. */
export const Stepper: React.FC<StepperProps> = ({ value, label, onStep, canDecrease, canIncrease }) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { t } = useTranslation();
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const onStepRef = useRef(onStep);
    onStepRef.current = onStep;
    // When the last touch-down (or held) step happened; screen readers only send a press, which steps then
    const lastPressStep = useRef(0);
    const step = (delta: number) => {
        lastPressStep.current = Date.now();
        onStepRef.current(delta);
    };

    const stopHold = () => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
    };
    useEffect(() => stopHold, []);

    const startHold = (delta: number) => {
        stopHold();
        step(delta);
        const tick = () => {
            step(delta);
            timer.current = setTimeout(tick, HOLD_INTERVAL_MS);
        };
        timer.current = setTimeout(tick, HOLD_DELAY_MS);
    };

    const renderButton = (delta: number, enabled: boolean) => {
        const Icon = delta < 0 ? Minus : Plus;
        return (
            <Pressable
                style={({ pressed }) => [styles.stepButton, pressed && styles.stepButtonPressed, !enabled && styles.stepButtonDisabled]}
                onPressIn={() => startHold(delta)}
                onPressOut={stopHold}
                onPress={() => {
                    if (Date.now() - lastPressStep.current > PRESS_IN_WINDOW_MS) onStepRef.current(delta);
                }}
                disabled={!enabled}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={t(delta < 0 ? 'repeat.decrease' : 'repeat.increase', { label })}
            >
                <Icon size={20} color={theme.iconPrimary} />
            </Pressable>
        );
    };

    // Reaching a bound disables the held button, which never reports the press ending
    useEffect(() => {
        if (!canDecrease || !canIncrease) stopHold();
    }, [canDecrease, canIncrease]);

    return (
        <View style={styles.stepper}>
            {renderButton(-1, canDecrease)}
            <Text style={styles.stepValue} accessibilityLabel={`${label}: ${value}`}>{value}</Text>
            {renderButton(1, canIncrease)}
        </View>
    );
};
