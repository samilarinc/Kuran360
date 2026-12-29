import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, Pressable, ScrollView, StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppButton } from '@/components/AppButton';
import { StarRating } from '@/components/StarRating';
import { useTheme } from '@/contexts/ThemeContext';
import { FEATURES, Feature, SadirvanRating, STAR_CRITERIA } from '@/services/sadirvan';
import { SPACING } from '@/theme';
import { SlidingModal } from '@/components/SlidingModal';

interface SadirvanRateSheetProps {
    visible: boolean;
    /** The user's earlier rating, to change it */
    initial: SadirvanRating | null;
    saving: boolean;
    onClose: () => void;
    onSave: (rating: SadirvanRating) => void;
}

const EMPTY: SadirvanRating = { cleanliness: 0, comfort: 0, hotWater: null, women: null, indoor: null, towel: null, womenCleanliness: null, womenComfort: null };
const WOMEN_CRITERIA = ['womenCleanliness', 'womenComfort'] as const;

/** Stars for each criterion and yes / no / don't know for each feature */
export const SadirvanRateSheet: React.FC<SadirvanRateSheetProps> = ({ visible, initial, saving, onClose, onSave }) => {
    const { t } = useTranslation();
    const { common } = useTheme();
    const insets = useSafeAreaInsets();
    const { height } = useWindowDimensions();
    const [rating, setRating] = useState<SadirvanRating>(initial ?? EMPTY);

    useEffect(() => {
        if (visible) setRating(initial ?? EMPTY);
    }, [visible, initial]);

    // The women's section may be left without stars, but not with half of them
    const complete = STAR_CRITERIA.every(c => rating[c] >= 1) && (!rating.women || !rating.womenCleanliness === !rating.womenComfort);
    const choices: { value: boolean | null; label: string }[] = [
        { value: true, label: t('sadirvan.yes') },
        { value: false, label: t('sadirvan.no') },
        { value: null, label: t('sadirvan.unknown') },
    ];

    const starRow = (criterion: typeof STAR_CRITERIA[number] | typeof WOMEN_CRITERIA[number]) => (
        <View key={criterion} style={[styles.row, common.rowBetween]}>
            <Text style={common.textStrong}>{t(`sadirvan.criteria.${criterion}`)}</Text>
            <StarRating
                value={rating[criterion] ?? 0}
                onChange={value => setRating(r => ({ ...r, [criterion]: value }))}
                size={26}
                accessibilityLabel={t(`sadirvan.criteria.${criterion}`)}
            />
        </View>
    );

    const featureRow = (feature: Feature) => (
        <View style={styles.row}>
            <Text style={[common.textStrong, common.mbXs]}>{t(`sadirvan.features.${feature}`)}</Text>
            <View style={common.segmented} accessibilityRole="radiogroup">
                {choices.map(choice => {
                    const selected = rating[feature] === choice.value;
                    return (
                        <TouchableOpacity
                            key={String(choice.value)}
                            style={[common.segment, selected && common.segmentActive]}
                            onPress={() => setRating(r => ({ ...r, [feature]: choice.value }))}
                            accessibilityRole="radio"
                            accessibilityState={{ selected }}
                        >
                            <Text style={[common.segmentText, selected && common.segmentTextActive]}>{choice.label}</Text>
                            {selected && <View style={common.segmentGilding} />}
                        </TouchableOpacity>
                    );
                })}
            </View>
        </View>
    );

    return (
        <SlidingModal visible={visible} onRequestClose={onClose}>
            <View style={common.sheetOverlay}>
                <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('audioBar.close')} />
                <View style={[common.sheetContainer, { paddingBottom: SPACING.sm + insets.bottom }]}>
                    <View style={common.sheetHandle} />
                    <View style={common.pickerHeader}>
                        <Text style={common.pickerHeaderTitle}>{t('sadirvan.rate')}</Text>
                        <TouchableOpacity onPress={onClose} style={common.pickerCloseButton} accessibilityLabel={t('audioBar.close')}>
                            <Text style={common.pickerCloseButtonText}>✕</Text>
                        </TouchableOpacity>
                    </View>
                    <ScrollView style={{ maxHeight: height * 0.7 - insets.bottom }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                        {STAR_CRITERIA.map(starRow)}
                        {FEATURES.map(feature => (
                            <React.Fragment key={feature}>
                                {featureRow(feature)}
                                {feature === 'women' && rating.women && WOMEN_CRITERIA.map(starRow)}
                            </React.Fragment>
                        ))}
                        <AppButton title={t('sadirvan.save')} onPress={() => onSave(rating)} disabled={!complete || saving} loading={saving} />
                    </ScrollView>
                </View>
            </View>
        </SlidingModal>
    );
};

const styles = StyleSheet.create({
    body: { paddingHorizontal: SPACING.lg, paddingTop: SPACING.sm },
    row: { marginBottom: SPACING.md },
});
