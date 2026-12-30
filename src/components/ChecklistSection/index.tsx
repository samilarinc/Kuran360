import React, { useRef, useState } from 'react';
import { Platform, View, Text, TextInput, TouchableOpacity, useWindowDimensions } from 'react-native';
import { Check, ChevronDown, ChevronUp, LucideIcon, PenLine, Plus, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { externalLinkProps, screenLinkProps } from '@/navigation/webLinks';
import { ProgressRing } from '@/components/ProgressRing';
import { CustomChecklistItem } from '@/utils/umrahTrip';
import { createStyles, STOP } from './index.styles';
import { guideTarget } from '@/services/guide';

/** From this window width the groups stand in two columns */
const WIDE = 900;
const CUSTOM_GROUP = 'custom';

export interface ChecklistGroup {
    key: string;
    Icon: LucideIcon;
    itemKeys: string[];
}

interface ChecklistSectionProps {
    groups: ChecklistGroup[];
    /** Must already hold the saved ticks on the first render: groups finished by then start folded */
    checklist: Record<string, boolean>;
    customItems: CustomChecklistItem[];
    onToggleItem: (key: string) => void;
    onAddCustom: (text: string) => void;
    onRemoveCustom: (id: string) => void;
    /** Brings a group into view after its stop on the route is pressed */
    onShowGroup: (group: View) => void;
    /** Optional links of a built-in item (e.g. e-visa site, Nusuk store page) */
    renderLinks?: (key: string) => React.ReactNode;
}

/** Custom items share the checklist dict with built-in ones under this prefix */
export const customKey = (id: string) => `custom:${id}`;

// react-native-web presses a checkbox with Enter only, while browsers use Space. This goes on the row around the
// checkbox, because the touchable replaces a key handler of its own
const spaceToggles = (onToggle: () => void) =>
    Platform.OS !== 'web' ? null : {
        onKeyDown: (event: any) => {
            if (event.key !== ' ' || event.target.getAttribute('role') !== 'checkbox') return;
            event.preventDefault();
            if (!event.repeat) onToggle();
        },
    };

export const ChecklistSection: React.FC<ChecklistSectionProps> = ({
    groups, checklist, customItems, onToggleItem, onAddCustom, onRemoveCustom, onShowGroup, renderLinks,
}) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const wide = useWindowDimensions().width >= WIDE;
    const [draft, setDraft] = useState('');
    const groupRefs = useRef<Record<string, View | null>>({});

    const leftIn = (keys: string[]) => keys.filter((k) => !checklist[k]).length;

    // A group finished while ticking stays open, so the rows below don't move under the thumb
    const [folded, setFolded] = useState<Record<string, boolean>>(() =>
        Object.fromEntries(groups.map((g) => [g.key, leftIn(g.itemKeys) === 0])),
    );

    const customKeys = customItems.map((c) => customKey(c.id));
    const stops: ChecklistGroup[] = customKeys.length
        ? [...groups, { key: CUSTOM_GROUP, Icon: PenLine, itemKeys: customKeys }]
        : groups;
    const left = leftIn(stops.flatMap((g) => g.itemKeys));

    const showGroup = (key: string) => {
        setFolded((prev) => ({ ...prev, [key]: false }));
        // Next frame: the group has unfolded, so the page is long enough to scroll to it
        requestAnimationFrame(() => {
            const group = groupRefs.current[key];
            if (group) onShowGroup(group);
        });
    };

    const submit = () => {
        const text = draft.trim();
        if (!text) return;
        onAddCustom(text);
        setDraft('');
    };

    const renderRow = (key: string, label: string, extra: { links?: React.ReactNode; remove?: React.ReactNode }) => {
        const checked = !!checklist[key];
        const toggle = () => onToggleItem(key);
        return (
            <View key={key} style={[styles.row, !!extra.remove && styles.rowFixed]} {...spaceToggles(toggle)}>
                <TouchableOpacity
                    style={[styles.tick, !!extra.links && styles.tickWithLinks]}
                    onPress={toggle}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked }}
                    aria-checked={checked}
                >
                    <View style={[styles.box, checked && styles.boxDone]}>
                        {checked && <Check size={16} strokeWidth={3} color={theme.accent} />}
                    </View>
                    <View style={styles.labelWrap}>
                        <Text style={[styles.label, checked && styles.labelDone]}>{label}</Text>
                    </View>
                </TouchableOpacity>
                {extra.links && <View style={styles.links}>{extra.links}</View>}
                {extra.remove}
            </View>
        );
    };

    const renderGroupTitle = (Icon: LucideIcon, key: string, remaining: number, total: number) => (
        <>
            <View style={styles.lead}><Icon size={20} color={theme.iconPrimary} /></View>
            <Text style={[common.textStrong, common.flex1]}>{t(`umrahChecklistScreen.groups.${key}`)}</Text>
            {total > 0 && (remaining > 0
                ? <Text style={styles.groupLeft}>{t('umrahChecklistScreen.left', { count: remaining })}</Text>
                : <Check size={18} strokeWidth={3} color={theme.accent} />)}
        </>
    );

    const renderGroup = ({ key, Icon, itemKeys }: ChecklistGroup) => {
        const open = !folded[key];
        const Chevron = open ? ChevronUp : ChevronDown;
        return (
            <View key={key} ref={(node) => { groupRefs.current[key] = node; }} style={common.groupCard}>
                <TouchableOpacity
                    style={styles.groupHead}
                    onPress={() => setFolded((prev) => ({ ...prev, [key]: open }))}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: open }}
                    aria-expanded={open}
                >
                    {renderGroupTitle(Icon, key, leftIn(itemKeys), itemKeys.length)}
                    <Chevron size={18} color={theme.textSecondary} />
                </TouchableOpacity>
                {open && (
                    <View style={styles.rows}>
                        {itemKeys.map((item) => renderRow(item, t(`umrahChecklistScreen.items.${item}`), {
                            links: renderLinks?.(item),
                        }))}
                    </View>
                )}
            </View>
        );
    };

    const customGroup = (
        <View key={CUSTOM_GROUP} ref={(node) => { groupRefs.current[CUSTOM_GROUP] = node; }} style={common.groupCard}>
            <View style={styles.groupHead}>{renderGroupTitle(PenLine, CUSTOM_GROUP, leftIn(customKeys), customKeys.length)}</View>
            {customItems.map((item) => renderRow(customKey(item.id), item.text, {
                remove: (
                    <TouchableOpacity
                        style={styles.remove}
                        onPress={() => onRemoveCustom(item.id)}
                        accessibilityRole="button"
                        accessibilityLabel={t('umrahChecklistScreen.removeItem', { item: item.text })}
                    >
                        <X size={18} color={theme.textSecondary} />
                    </TouchableOpacity>
                ),
            }))}
            <View style={styles.addRow}>
                <View style={styles.lead}><Plus size={20} color={theme.textSecondary} /></View>
                <TextInput
                    style={styles.addInput}
                    value={draft}
                    onChangeText={setDraft}
                    onSubmitEditing={submit}
                    placeholder={t('umrahChecklistScreen.addPlaceholder')}
                    placeholderTextColor={theme.textSecondary}
                    accessibilityLabel={t('umrahChecklistScreen.addPlaceholder')}
                    returnKeyType="done"
                    blurOnSubmit={false}
                    maxLength={120}
                />
                {!!draft.trim() && (
                    <TouchableOpacity style={styles.addButton} onPress={submit} accessibilityRole="button">
                        <Text style={styles.addButtonText}>{t('umrahChecklistScreen.addItem')}</Text>
                    </TouchableOpacity>
                )}
            </View>
        </View>
    );

    const half = Math.ceil(groups.length / 2);

    return (
        <View style={styles.section}>
            <View style={styles.header}>
                <Text style={[common.titleLarge, styles.headerTitle]} accessibilityRole="header">
                    {t('umrahChecklistScreen.checklistTitle')}
                </Text>
                <Text style={[styles.left, left === 0 && styles.leftDone]} accessibilityLiveRegion="polite">
                    {left ? t('umrahChecklistScreen.left', { count: left }) : t('umrahChecklistScreen.allReady')}
                </Text>
            </View>

            <View ref={guideTarget('umrah-checklist-route')} collapsable={false} style={styles.route}>
                {stops.map(({ key, Icon, itemKeys }, i) => {
                    const total = itemKeys.length;
                    const remaining = leftIn(itemKeys);
                    const finished = remaining === 0;
                    const joined = finished && i > 0 && leftIn(stops[i - 1].itemKeys) === 0;
                    return (
                        <TouchableOpacity
                            key={key}
                            style={styles.stop}
                            onPress={() => showGroup(key)}
                            accessibilityRole="button"
                            accessibilityLabel={`${t(`umrahChecklistScreen.groups.${key}`)}, ${t('umrahChecklistScreen.progress', { done: total - remaining, total })}`}
                        >
                            {i > 0 && <View style={[styles.stopLine, joined && styles.stopLineDone]} />}
                            {finished ? (
                                <View style={styles.stopDone}><Icon size={20} color={theme.featuredIcon} /></View>
                            ) : (
                                <ProgressRing size={STOP} strokeWidth={3} progress={((total - remaining) / total) * 100}>
                                    <Icon size={20} color={theme.iconPrimary} />
                                </ProgressRing>
                            )}
                            <Text style={styles.stopText}>
                                {finished ? t('umrahChecklistScreen.ready') : t('umrahChecklistScreen.left', { count: remaining })}
                            </Text>
                        </TouchableOpacity>
                    );
                })}
            </View>

            <View style={[styles.columns, wide && styles.columnsWide]}>
                <View style={[styles.column, wide && styles.columnWide]}>{groups.slice(0, half).map(renderGroup)}</View>
                <View style={[styles.column, wide && styles.columnWide]}>
                    {groups.slice(half).map(renderGroup)}
                    {customGroup}
                </View>
            </View>
        </View>
    );
};

interface ChecklistLinkProps {
    label: string;
    icon?: React.ReactNode;
    onPress: () => void;
    /** The other site it opens, for the web's right click menu; without one it opens a screen */
    url?: string;
}

/** A link that belongs to a checklist item, e.g. the official site for that task */
export const ChecklistLink: React.FC<ChecklistLinkProps> = ({ label, icon, onPress, url }) => {
    const styles = useThemedStyles(createStyles);
    return (
        <TouchableOpacity style={styles.link} onPress={onPress} accessibilityRole="link" {...(url ? externalLinkProps(url) : screenLinkProps)}>
            {icon}
            <Text style={styles.linkText}>{label}</Text>
        </TouchableOpacity>
    );
};
