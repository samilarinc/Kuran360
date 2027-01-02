import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { PrayerMethodId } from '@/data/prayerMethods';
import type { SunDay } from '@/utils/sunDay';
import type { SunScene } from '@/utils/sunScene';
import { Driven } from './Driven';
import { sunWords, useSentence } from './Readout';
import { PAPER } from './colors';
import type { SunClock } from './sunClock';

const SIZE = 64;
/** Spoken once the sun has come to rest */
const SETTLED_MS = 250;

interface SunHandleProps {
    clock: SunClock;
    day: SunDay;
    scene: SunScene;
    method: PrayerMethodId;
    onStep: (step: 1 | -1) => void;
    onNudge: (minutes: number) => void;
}

/** The sun as a control for the keyboard and for screen readers; fingers and the mouse move it through the whole scene */
export const SunHandle: React.FC<SunHandleProps> = ({ clock, day, scene, method, onStep, onNudge }) => {
    const { t } = useTranslation();
    const sentence = useSentence();
    const [minute, setMinute] = useState(() => clock.get().minute);
    const [focused, setFocused] = useState(false);
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const settle = () => {
            clearTimeout(timer);
            timer = setTimeout(() => setMinute(clock.get().minute), SETTLED_MS);
        };
        settle();
        const unsubscribe = clock.subscribe(settle);
        return () => {
            clearTimeout(timer);
            unsubscribe();
        };
    }, [clock, day]);

    const words = sunWords(day, method, minute);
    const spoken = [
        words.clock,
        words.running && t(`prayerTimesScreen.prayers.${words.running}`),
        sentence(words),
        t(words.altitude >= 0 ? 'sun.above' : 'sun.below', { angle: Math.abs(Math.round(words.altitude)) }),
    ].filter(Boolean).join(', ');

    const onKeyDown = (event: { key: string; preventDefault: () => void }) => {
        // To the right is later only where the sun goes that way
        const right = day.facesSouth ? 1 : -1;
        const steps: Record<string, () => void> = {
            ArrowRight: () => onStep(right), ArrowLeft: () => onStep(right === 1 ? -1 : 1),
            ArrowUp: () => onNudge(1), ArrowDown: () => onNudge(-1), PageUp: () => onNudge(15), PageDown: () => onNudge(-15),
        };
        if (!steps[event.key]) return;
        event.preventDefault();
        steps[event.key]();
    };
    const web: object = Platform.OS === 'web' ? {
        tabIndex: 0, onKeyDown, 'aria-valuemin': 0, 'aria-valuemax': Math.round(scene.span), 'aria-valuenow': Math.round(minute), 'aria-valuetext': spoken,
    } : {};

    return (
        <Driven clock={clock} x={scene.tracks.x} y={scene.tracks.y} reachable style={styles.place}>
            <View
                style={[styles.handle, focused && styles.focused]}
                accessible
                accessibilityRole="adjustable"
                accessibilityLabel={t('sun.sun')}
                accessibilityValue={{ text: spoken }}
                accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
                onAccessibilityAction={({ nativeEvent }) => onStep(nativeEvent.actionName === 'increment' ? 1 : -1)}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                {...web}
            />
        </Driven>
    );
};

const styles = StyleSheet.create({
    place: {
        position: 'absolute',
        left: -SIZE / 2,
        top: -SIZE / 2,
        width: SIZE,
        height: SIZE,
    },
    handle: {
        width: SIZE,
        height: SIZE,
        borderRadius: SIZE / 2,
        borderWidth: 2,
        borderColor: 'transparent',
        ...(Platform.OS === 'web' ? { outlineStyle: 'none' } as object : {}),
    },
    focused: {
        borderColor: PAPER,
    },
});
