import React from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp, EyeOff, Minus, Plus } from 'lucide-react-native';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { AVAILABLE_TOOLS, MenuToolId, passageToolId } from '@/data/menuTools';
import { MY_VERSES_PRESETS } from '@/data/myVersesPresets';
import { useMenuShortcuts } from '@/hooks/useMenuShortcuts';
import { useShortcutTool } from '@/hooks/useShortcutTools';
import { MAX_SHORTCUTS } from '@/services/menuShortcuts';
import { useMyVerses } from '@/services/myVerses';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';

interface ShortcutsSheetProps {
    visible: boolean;
    onClose: () => void;
}

/** Choose and order the main menu's shortcuts: the pinned ones with up/down/remove, then every other tool to add */
export const ShortcutsSheet: React.FC<ShortcutsSheetProps> = ({ visible, onClose }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const insets = useSafeAreaInsets();
    const { pinned, isFull, toggle, move, setHidden } = useMenuShortcuts();
    const shortcutTool = useShortcutTool();
    const own = useMyVerses();
    // The user's own passages sit under My Verses, the ready ones after all the tools
    const all = [...new Set([
        ...AVAILABLE_TOOLS.flatMap(id => (id === 'my-verses' ? [id, ...own.map(passageToolId)] : [id])),
        ...MY_VERSES_PRESETS.map(passageToolId),
    ])];
    const others = all.filter(id => !pinned.includes(id));

    const renderRow = (id: MenuToolId, index: number, isPinnedRow: boolean) => {
        const tool = shortcutTool(id);
        const color = tool.tone === 'quran' ? theme.iconPrimary : theme.accent;
        const { title } = tool;
        return (
            <View key={id} style={[styles.row, index > 0 && styles.rowDivider]}>
                <View style={[styles.icon, { backgroundColor: color + '1F' }]}>
                    <tool.Icon size={18} color={color} />
                </View>
                <Text style={styles.title} numberOfLines={1}>{title}</Text>
                {isPinnedRow && (
                    <>
                        <TouchableOpacity
                            style={styles.iconButton}
                            onPress={() => move(id, -1)}
                            disabled={index === 0}
                            accessibilityLabel={t('shortcuts.moveUp', { title })}
                        >
                            <ChevronUp size={20} color={index === 0 ? theme.border : theme.iconPrimary} />
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={styles.iconButton}
                            onPress={() => move(id, 1)}
                            disabled={index === pinned.length - 1}
                            accessibilityLabel={t('shortcuts.moveDown', { title })}
                        >
                            <ChevronDown size={20} color={index === pinned.length - 1 ? theme.border : theme.iconPrimary} />
                        </TouchableOpacity>
                    </>
                )}
                <TouchableOpacity
                    style={styles.iconButton}
                    onPress={() => toggle(id)}
                    disabled={!isPinnedRow && isFull}
                    accessibilityLabel={`${title}: ${isPinnedRow ? t('shortcuts.unpin') : t('shortcuts.pin')}`}
                >
                    {isPinnedRow
                        ? <Minus size={20} color={theme.error} />
                        : <Plus size={20} color={isFull ? theme.border : theme.iconPrimary} />}
                </TouchableOpacity>
            </View>
        );
    };

    return (
        <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
            <View style={common.sheetOverlay}>
                <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('shortcuts.close')} />
                <View style={[common.sheetContainer, { paddingBottom: SPACING.lg + insets.bottom }]}>
                    <View style={common.sheetHandle} />
                    <View style={common.pickerHeader}>
                        <Text style={common.pickerHeaderTitle}>{t('shortcuts.editTitle')}</Text>
                        <TouchableOpacity onPress={onClose} style={common.pickerCloseButton} accessibilityLabel={t('shortcuts.close')}>
                            <Text style={common.pickerCloseButtonText}>✕</Text>
                        </TouchableOpacity>
                    </View>
                    <ScrollView contentContainerStyle={styles.body}>
                        <Text style={common.groupLabel}>{t('shortcuts.pinnedTitle', { count: pinned.length, max: MAX_SHORTCUTS })}</Text>
                        <View style={[common.groupCard, common.mbLg]}>
                            {pinned.length === 0
                                ? <Text style={styles.empty}>{t('shortcuts.pinnedEmpty')}</Text>
                                : pinned.map((id, index) => renderRow(id, index, true))}
                        </View>
                        <Text style={common.groupLabel}>{t('shortcuts.addTitle')}</Text>
                        <View style={common.groupCard}>
                            {others.map((id, index) => renderRow(id, index, false))}
                        </View>
                        {/* Comes back from Settings, or by pinning a tool from a menu */}
                        <TouchableOpacity
                            style={styles.hide}
                            onPress={() => { setHidden(true); onClose(); }}
                            accessibilityRole="button"
                        >
                            <EyeOff size={16} color={theme.textSecondary} />
                            <Text style={styles.hideText}>{t('shortcuts.hide')}</Text>
                        </TouchableOpacity>
                    </ScrollView>
                </View>
            </View>
        </Modal>
    );
};

const createStyles = (theme: Theme, _common: CommonStyles) => StyleSheet.create({
    body: {
        padding: SPACING.md,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        minHeight: 48,
        paddingLeft: SPACING.md,
        paddingRight: SPACING.xs,
    },
    rowDivider: {
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: theme.border,
    },
    icon: {
        width: 32,
        height: 32,
        borderRadius: RADIUS.sm,
        alignItems: 'center',
        justifyContent: 'center',
    },
    title: {
        flex: 1,
        fontSize: FONT_SIZES.medium,
        color: theme.text,
    },
    iconButton: {
        width: 40,
        height: 40,
        alignItems: 'center',
        justifyContent: 'center',
    },
    hide: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: SPACING.sm,
        minHeight: 48,
        marginTop: SPACING.md,
    },
    hideText: {
        fontSize: FONT_SIZES.medium,
        color: theme.textSecondary,
    },
    empty: {
        fontSize: 14,
        lineHeight: 20,
        color: theme.textSecondary,
        padding: SPACING.md,
    },
});
