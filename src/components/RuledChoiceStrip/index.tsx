import React, { useEffect, useRef, useState } from 'react';
import { LayoutChangeEvent, ScrollView, StyleSheet, View } from 'react-native';
import { RuledChoice } from '@/components/RuledChoice';
import { useWebDragScroll } from '@/hooks/useWebDragScroll';
import { SPACING, TOUCH } from '@/theme';

interface RuledChoiceStripProps<T extends string> {
    options: { value: T; label: string }[];
    value: T;
    onChange: (value: T) => void;
    accessibilityLabel: string;
    /** `start` lines the choices up with the text around them; the default centers them */
    align?: 'center' | 'start';
}

/** Choices side by side in one line that scrolls sideways when they don't fit; the chosen one is kept in view */
export const RuledChoiceStrip = <T extends string>({ options, value, onChange, accessibilityLabel, align = 'center' }: RuledChoiceStripProps<T>) => {
    const scroll = useRef<ScrollView>(null);
    const placed = useRef(false);
    const [width, setWidth] = useState(0);
    const [boxes, setBoxes] = useState<Partial<Record<T, { x: number; width: number }>>>({});
    useWebDragScroll(scroll);

    const box = boxes[value];
    useEffect(() => {
        if (!box || !width) return;
        scroll.current?.scrollTo({ x: Math.max(0, box.x - (width - box.width) / 2), animated: placed.current });
        placed.current = true;
    }, [box, width]);

    return (
        <ScrollView
            ref={scroll}
            horizontal
            style={styles.strip}
            contentContainerStyle={[styles.content, align === 'start' && styles.contentStart]}
            showsHorizontalScrollIndicator={false}
            onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
            accessibilityLabel={accessibilityLabel}
        >
            {options.map(option => (
                <View
                    key={option.value}
                    onLayout={(e: LayoutChangeEvent) => {
                        const { x, width: optionWidth } = e.nativeEvent.layout;
                        setBoxes(current => ({ ...current, [option.value]: { x, width: optionWidth } }));
                    }}
                >
                    <RuledChoice label={option.label} selected={option.value === value} onPress={() => onChange(option.value)} />
                </View>
            ))}
        </ScrollView>
    );
};

const styles = StyleSheet.create({
    strip: {
        flexGrow: 1,
        flexShrink: 1,
    },
    // Centered when every choice fits
    content: {
        flexGrow: 1,
        justifyContent: 'center',
        alignItems: 'center',
        minHeight: TOUCH.min,
        gap: SPACING.lg,
        paddingHorizontal: SPACING.md,
    },
    contentStart: {
        justifyContent: 'flex-start',
        paddingHorizontal: 0,
    },
});
