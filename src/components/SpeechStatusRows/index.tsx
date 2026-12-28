import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { TFunction } from 'i18next';
import { useThemedStyles } from '@/contexts/ThemeContext';
import { SPACING, Theme } from '@/theme';
import type { CommonStyles } from '@/contexts/ThemeContext';
import type { VerseModel } from '@/services/verseModels';
import type { ModelState } from '@/hooks/useSpeechModel';

export interface StatusRow {
    label: string;
    color: string;
    value: string;
}

/** The "speech model" row shared by the screens that recognize speech. */
export const getSpeechEngineRows = (
    t: TFunction,
    theme: Theme,
    activeModel: VerseModel | null,
    modelState: ModelState,
): StatusRow[] => {
    const ok = theme.success;
    const warn = theme.warning;
    const bad = theme.error;
    const muted = theme.textSecondary;

    const modelRow = !activeModel
        ? { color: bad, value: t('verseFinder.status.noModel') }
        : {
            color: modelState.status === 'ready' ? ok : modelState.status === 'error' ? bad : modelState.status === 'loading' ? warn : muted,
            value: `${t(`verseFinder.models.${activeModel.id}.name`)} · ${t(`verseFinder.status.modelStates.${modelState.status}`)}`,
        };

    return [{ label: t('verseFinder.status.model'), ...modelRow }];
};

export const SpeechStatusRows: React.FC<{ rows: StatusRow[] }> = ({ rows }) => {
    const styles = useThemedStyles(createStyles);
    return (
        <>
            {rows.map(row => (
                <View key={row.label} style={styles.row}>
                    <Text style={styles.label}>{row.label}</Text>
                    <View style={styles.valueWrap}>
                        <View style={[styles.dot, { backgroundColor: row.color }]} />
                        <Text style={styles.value}>{row.value}</Text>
                    </View>
                </View>
            ))}
        </>
    );
};

const createStyles = (_theme: Theme, common: CommonStyles) => StyleSheet.create({
    row: {
        ...common.rowBetween,
        paddingVertical: SPACING.xs,
        gap: SPACING.md,
    },
    label: {
        ...common.text,
    },
    valueWrap: {
        ...common.row,
        flex: 1,
        justifyContent: 'flex-end',
    },
    value: {
        ...common.text,
        flexShrink: 1,
        textAlign: 'right',
    },
    dot: {
        width: 8,
        height: 8,
        borderRadius: 4,
        marginRight: SPACING.xs,
    },
});
