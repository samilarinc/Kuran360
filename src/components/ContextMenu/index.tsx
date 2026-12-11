import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions, LayoutChangeEvent } from 'react-native';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import type { VerseAction } from '../VerseActionsSheet';
import { createStyles, MENU_MIN_WIDTH } from './index.styles';

export interface ContextMenuItem extends VerseAction {
    /** Starts a new group: a hairline above it */
    separatorBefore?: boolean;
}

export interface ContextMenuAnchor {
    x: number;
    y: number;
}

interface ContextMenuProps {
    /** Where the right click landed; null hides the menu */
    anchor: ContextMenuAnchor | null;
    /** Names what the menu acts on, e.g. a verse reference */
    title?: string;
    items: ContextMenuItem[];
    onClose: () => void;
}

// Kept clear of the window's edges
const EDGE = 8;

/** Swallows the browser's menu on the menu itself and its backdrop (a second right click closes the menu instead) */
const blockNativeMenu = { onContextMenu: (event: any) => event.preventDefault() } as object;

/**
 * Web right-click menu at the pointer, kept inside the window. Closes on Escape, a click outside, scrolling (wheel,
 * touch or page keys) and resizing; the arrow keys, Home and End move through it and Enter or Space picks.
 */
export const ContextMenu: React.FC<ContextMenuProps> = ({ anchor, title, items, onClose }) => {
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { width, height } = useWindowDimensions();
    const [size, setSize] = useState<{ width: number; height: number } | null>(null);
    const [focused, setFocused] = useState(-1);

    const pick = (item: ContextMenuItem) => {
        onClose();
        item.onPress();
    };

    // Read by the document listeners without re-adding them on every change
    const latest = useRef({ items, focused, onClose, pick });
    latest.current = { items, focused, onClose, pick };

    useEffect(() => {
        setFocused(-1);
        setSize(null);
        const win = (globalThis as any).window;
        if (!anchor || !win) return;
        const close = () => latest.current.onClose();
        const onKeyDown = (event: any) => {
            const { items: list, focused: index, pick: choose } = latest.current;
            const step = (from: number, delta: number) => (from + delta + list.length) % list.length;
            switch (event.key) {
                case 'Escape':
                case 'Tab':
                case 'PageUp':
                case 'PageDown':
                    close();
                    break;
                case 'ArrowDown':
                    setFocused(index < 0 ? 0 : step(index, 1));
                    break;
                case 'ArrowUp':
                    setFocused(index < 0 ? list.length - 1 : step(index, -1));
                    break;
                case 'Home':
                    setFocused(0);
                    break;
                case 'End':
                    setFocused(list.length - 1);
                    break;
                case 'Enter':
                case ' ':
                    if (index >= 0) choose(list[index]);
                    break;
                default:
                    return;
            }
            event.preventDefault();
            event.stopPropagation();
        };
        win.addEventListener('keydown', onKeyDown, true);
        // The backdrop covers the page, so it scrolls only by wheel or touch (and keys, above). Plain scroll events
        // won't do: opening the modal itself scrolls the page's container.
        win.addEventListener('wheel', close, { capture: true, passive: true });
        win.addEventListener('touchmove', close, { capture: true, passive: true });
        win.addEventListener('resize', close);
        win.addEventListener('blur', close);
        return () => {
            win.removeEventListener('keydown', onKeyDown, true);
            win.removeEventListener('wheel', close, { capture: true });
            win.removeEventListener('touchmove', close, { capture: true });
            win.removeEventListener('resize', close);
            win.removeEventListener('blur', close);
        };
    }, [anchor]);

    if (!anchor) return null;

    // Opens down and to the right of the pointer; flips up or slides left where the window ends
    const menuWidth = size?.width ?? MENU_MIN_WIDTH;
    const menuHeight = size?.height ?? 0;
    const left = Math.max(EDGE, Math.min(anchor.x, width - menuWidth - EDGE));
    const top = anchor.y + menuHeight > height - EDGE ? Math.max(EDGE, anchor.y - menuHeight) : anchor.y;

    return (
        <Modal visible transparent animationType="none" onRequestClose={onClose}>
            <View style={StyleSheet.absoluteFill} {...blockNativeMenu}>
                <Pressable
                    style={StyleSheet.absoluteFill}
                    onPress={onClose}
                    {...{ onContextMenu: (event: any) => { event.preventDefault(); onClose(); } }}
                />
                <View
                    style={[common.groupCard, styles.menu, { left, top }, !size && styles.unmeasured]}
                    onLayout={(event: LayoutChangeEvent) => {
                        const { width: w, height: h } = event.nativeEvent.layout;
                        setSize(prev => (prev && prev.width === w && prev.height === h ? prev : { width: w, height: h }));
                    }}
                    accessibilityRole="menu"
                    accessibilityLabel={title}
                >
                    {!!title && <Text style={styles.title} numberOfLines={1}>{title}</Text>}
                    {items.map((item, index) => {
                        const { key, icon: Icon, label, active, separatorBefore } = item;
                        const isFocused = index === focused;
                        return (
                            <React.Fragment key={key}>
                                {separatorBefore && index > 0 && <View style={styles.separator} />}
                                <Pressable
                                    style={[styles.row, isFocused && styles.rowFocused]}
                                    onPress={() => pick(item)}
                                    onHoverIn={() => setFocused(index)}
                                    onHoverOut={() => setFocused(current => (current === index ? -1 : current))}
                                    accessibilityRole="menuitem"
                                >
                                    {isFocused && <View style={styles.rowRule} />}
                                    <Icon size={16} color={active ? theme.accent : theme.iconPrimary} />
                                    <Text style={styles.label} numberOfLines={1}>{label}</Text>
                                </Pressable>
                            </React.Fragment>
                        );
                    })}
                </View>
            </View>
        </Modal>
    );
};
