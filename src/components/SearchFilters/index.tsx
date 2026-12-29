import React, { useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SelectBox } from '@/components/SelectBox';
import { TranslationPickerModal } from '@/components/TranslationPickerModal';
import { SPACING } from '@/theme';
import { Surah } from '@/types';
import { getSurahName } from '@/utils/surahName';

const SCOPES = ['everywhere', 'favorite', 'selected', 'all-translations', 'arabic', 'transliteration'] as const;
export type SearchScope = typeof SCOPES[number];

const SCOPE_LABELS: Record<SearchScope, string> = {
    everywhere: 'searchScreen.scope.everywhere',
    favorite: 'searchScreen.scope.favorite',
    selected: 'searchScreen.scope.selected',
    'all-translations': 'searchScreen.scope.allTranslations',
    arabic: 'searchScreen.scope.arabic',
    transliteration: 'searchScreen.scope.transliteration',
};

const ALL_SURAHS = 'all';
// iOS can't open a modal while another one is still closing
const MENU_CLOSE_MS = Platform.OS === 'ios' ? 400 : 0;

interface SearchFiltersProps {
    scope: SearchScope;
    onChangeScope: (scope: SearchScope) => void;
    translation: string;
    translations: string[];
    onChangeTranslation: (translation: string) => void;
    surahs: Surah[];
    /** Results per surah in mushaf order, shown beside the names */
    counts: number[];
    selectedSurah: number | null;
    onChangeSurah: (surahNumber: number | null) => void;
    fuzzy: boolean;
    onChangeFuzzy: (fuzzy: boolean) => void;
}

/** Where to search, in which surah and how closely: three words on one line, each opening its own menu */
export const SearchFilters: React.FC<SearchFiltersProps> = ({
    scope, onChangeScope, translation, translations, onChangeTranslation,
    surahs, counts, selectedSurah, onChangeSurah, fuzzy, onChangeFuzzy,
}) => {
    const { t } = useTranslation();
    const [pickingTranslation, setPickingTranslation] = useState(false);
    const pickTranslation = () => setTimeout(() => setPickingTranslation(true), MENU_CLOSE_MS);

    const surahOptions = useMemo(() => [
        { value: ALL_SURAHS, label: t('searchScreen.surahFilter.all') },
        ...surahs.map(surah => ({
            value: String(surah.number),
            label: `${surah.number}. ${getSurahName(t, surah)}`,
            note: counts[surah.number - 1] ? String(counts[surah.number - 1]) : undefined,
        })),
    ], [surahs, counts, t]);
    const surah = selectedSurah ? surahs.find(s => s.number === selectedSurah) : undefined;

    return (
        <View style={styles.row}>
            <SelectBox
                variant="text"
                style={styles.filter}
                accessibilityLabel={t('searchScreen.scope.title')}
                options={SCOPES.map(value => ({ value, label: t(SCOPE_LABELS[value]) }))}
                value={scope}
                fieldLabel={scope === 'selected' ? translation : undefined}
                onChange={value => {
                    onChangeScope(value);
                    if (value === 'selected') pickTranslation();
                }}
                onReselect={() => {
                    if (scope === 'selected') pickTranslation();
                }}
            />
            <SelectBox
                variant="text"
                style={styles.filter}
                accessibilityLabel={t('searchScreen.surahFilter.title')}
                options={surahOptions}
                value={selectedSurah ? String(selectedSurah) : ALL_SURAHS}
                fieldLabel={surah && getSurahName(t, surah)}
                onChange={value => onChangeSurah(value === ALL_SURAHS ? null : Number(value))}
            />
            <SelectBox
                variant="text"
                style={styles.filter}
                accessibilityLabel={t('searchScreen.matchType.title')}
                options={[
                    { value: 'exact', label: t('searchScreen.matchType.exact') },
                    { value: 'fuzzy', label: t('searchScreen.matchType.fuzzy') },
                ]}
                value={fuzzy ? 'fuzzy' : 'exact'}
                onChange={value => onChangeFuzzy(value === 'fuzzy')}
            />
            <TranslationPickerModal
                visible={pickingTranslation}
                title={t('searchScreen.scope.selected')}
                options={translations.map(name => ({ id: name, label: name }))}
                selectedId={translation}
                onSelect={onChangeTranslation}
                onClose={() => setPickingTranslation(false)}
            />
        </View>
    );
};

const styles = StyleSheet.create({
    row: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        gap: SPACING.sm,
    },
    filter: { flexShrink: 1 },
});
