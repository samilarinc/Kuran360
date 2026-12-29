import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp, EyeOff, Minus, Plus } from 'lucide-react-native';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { useUserData } from '@/contexts/UserDataContext';
import { isAvailableTool, MenuToolId, passageToolId, RESUME_TOOL_ID, TOOL_GROUPS, verseToolId } from '@/data/menuTools';
import { MY_VERSES_PRESETS } from '@/data/myVersesPresets';
import { useMenuShortcuts } from '@/hooks/useMenuShortcuts';
import { useShortcutTool } from '@/hooks/useShortcutTools';
import { useTestingTools } from '@/hooks/useTestingTools';
import { MAX_SHORTCUTS } from '@/services/menuShortcuts';
import { useMyVerses } from '@/services/myVerses';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';
import { SlidingModal } from '@/components/SlidingModal';

interface ShortcutsSheetProps {
    visible: boolean;
    onClose: () => void;
}

/** Choose and order the main menu's shortcuts: the pinned ones with up/down/remove, then the other tools to add, in groups that open one at a time */
export const ShortcutsSheet: React.FC<ShortcutsSheetProps> = ({ visible, onClose }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const insets = useSafeAreaInsets();
    const { pinned, isFull, toggle, move, setHidden } = useMenuShortcuts();
    const shortcutTool = useShortcutTool();
    const { isTesting } = useTestingTools();
    const own = useMyVerses();
    const { lastRead } = useUserData();
    const [openGroup, setOpenGroup] = useState<string | null>(null);
    const readingPlaces = {
        id: 'last-read',
        titleKey: 'shortcuts.lastRead',
        tools: lastRead.length > 0 ? [RESUME_TOOL_ID, ...lastRead.map(place => verseToolId(place.surahNumber, place.verseNumber))] : [],
    };
    const groups = [readingPlaces, ...TOOL_GROUPS]
        .map(group => {
            const passages = group.id === 'my-verses' ? [...own, ...MY_VERSES_PRESETS].map(passageToolId) : [];
            const tools = [...new Set([...group.tools, ...passages])];
            return { ...group, tools: tools.filter(id => isAvailableTool(id) && !isTesting(id) && !pinned.includes(id)) };
        })
        .filter(group => group.tools.length > 0);

    const close = () => {
        setOpenGroup(null);
        onClose();
    };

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
        <SlidingModal visible={visible} onRequestClose={close}>
            <View style={common.sheetOverlay}>
                <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel={t('shortcuts.close')} />
                <View style={[common.sheetContainer, { paddingBottom: SPACING.lg + insets.bottom }]}>
                    <View style={common.sheetHandle} />
                    <View style={common.pickerHeader}>
                        <Text style={common.pickerHeaderTitle}>{t('shortcuts.editTitle')}</Text>
                        <TouchableOpacity onPress={close} style={common.pickerCloseButton} accessibilityLabel={t('shortcuts.close')}>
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
                            {groups.map((group, index) => {
                                const open = group.id === openGroup;
                                const Chevron = open ? ChevronUp : ChevronDown;
                                return (
                                    <View key={group.id} style={index > 0 && styles.rowDivider}>
                                        <TouchableOpacity
                                            style={styles.groupRow}
                                            onPress={() => setOpenGroup(open ? null : group.id)}
                                            activeOpacity={0.6}
                                            accessibilityRole="button"
                                            accessibilityState={{ expanded: open }}
                                        >
                                            <Text style={[styles.title, styles.groupTitle]}>{t(group.titleKey)}</Text>
                                            <Text style={common.smallText}>{group.tools.length}</Text>
                                            <Chevron size={20} color={theme.iconPrimary} />
                                        </TouchableOpacity>
                                        {open && group.tools.map(id => renderRow(id, 1, false))}
                                    </View>
                                );
                            })}
                        </View>
                        {/* Comes back from Settings, or by pinning a tool from a menu */}
                        <TouchableOpacity
                            style={styles.hide}
                            onPress={() => { setHidden(true); close(); }}
                            accessibilityRole="button"
                        >
                            <EyeOff size={16} color={theme.textSecondary} />
                            <Text style={styles.hideText}>{t('shortcuts.hide')}</Text>
                        </TouchableOpacity>
                    </ScrollView>
                </View>
            </View>
        </SlidingModal>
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
    groupRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        minHeight: 52,
        // The chevron lines up with the rows' plus signs
        paddingLeft: SPACING.md,
        paddingRight: SPACING.xs + 10,
    },
    groupTitle: {
        fontWeight: '600',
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
        // Room for the marks on Â and İ, which a one-line text cuts off
        lineHeight: 26,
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
