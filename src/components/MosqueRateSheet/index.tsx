import React, { useEffect, useState } from 'react';
import {
    View,
    Text,
    TextInput,
    TouchableOpacity,
    Pressable,
    ScrollView,
    KeyboardAvoidingView,
    Platform,
    StyleSheet,
    useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppButton } from '@/components/AppButton';
import { StarRating } from '@/components/StarRating';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import {
    EMPTY_MOSQUE_RATING, isRatingComplete, MAX_COMMENT_LENGTH, MOSQUE_FEATURES, MOSQUE_STAR_CRITERIA, MosqueFeature, MosqueRating,
} from '@/services/mosqueReviews';
import { FONT_SIZES, SPACING, Theme } from '@/theme';
import { SlidingModal } from '@/components/SlidingModal';

const TOUCH_MIN = 44;

interface MosqueRateSheetProps {
    visible: boolean;
    /** What the sheet opens with: the user's earlier rating and comment, or a first rating just started */
    initial: { rating: MosqueRating; comment: string } | null;
    saving: boolean;
    onClose: () => void;
    onSave: (rating: MosqueRating, comment: string) => void;
}

/** Stars for each criterion (tapping the same star again clears it), yes / no / don't know for each feature, and a comment */
export const MosqueRateSheet: React.FC<MosqueRateSheetProps> = ({ visible, initial, saving, onClose, onSave }) => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const insets = useSafeAreaInsets();
    const { height } = useWindowDimensions();
    const [rating, setRating] = useState<MosqueRating>(initial?.rating ?? EMPTY_MOSQUE_RATING);
    const [comment, setComment] = useState(initial?.comment ?? '');

    useEffect(() => {
        if (!visible) return;
        setRating(initial?.rating ?? EMPTY_MOSQUE_RATING);
        setComment(initial?.comment ?? '');
    }, [visible, initial]);

    const choices: { value: boolean | null; label: string }[] = [
        { value: true, label: t('mosqueReviews.yes') },
        { value: false, label: t('mosqueReviews.no') },
        { value: null, label: t('mosqueReviews.unknown') },
    ];

    const featureRow = (feature: MosqueFeature) => (
        <View key={feature} style={styles.row}>
            <Text style={[common.textStrong, common.mbXs]}>{t(`mosqueReviews.features.${feature}`)}</Text>
            <View style={common.segmented} accessibilityRole="radiogroup">
                {choices.map(choice => {
                    const selected = rating[feature] === choice.value;
                    return (
                        <TouchableOpacity
                            key={String(choice.value)}
                            style={[common.segment, styles.segment, selected && common.segmentActive]}
                            onPress={() => setRating(r => ({ ...r, [feature]: choice.value }))}
                            accessibilityRole="radio"
                            aria-checked={selected}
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
            <KeyboardAvoidingView style={common.sheetOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('audioBar.close')} />
                <View style={[common.sheetContainer, { paddingBottom: SPACING.sm + insets.bottom }]}>
                    <View style={common.sheetHandle} />
                    <View style={common.pickerHeader}>
                        <Text style={common.pickerHeaderTitle}>{t('mosqueReviews.rate')}</Text>
                        <TouchableOpacity onPress={onClose} style={styles.close} accessibilityLabel={t('audioBar.close')}>
                            <Text style={common.pickerCloseButtonText}>✕</Text>
                        </TouchableOpacity>
                    </View>
                    <ScrollView style={{ maxHeight: height * 0.75 - insets.bottom }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                        {MOSQUE_STAR_CRITERIA.map(criterion => (
                            <View key={criterion} style={[common.rowBetween, common.gapSm]}>
                                <Text style={[common.textStrong, common.flex1]}>{t(`mosqueReviews.criteria.${criterion}`)}</Text>
                                <StarRating
                                    value={rating[criterion]}
                                    onChange={value => setRating(r => ({ ...r, [criterion]: r[criterion] === value ? 0 : value }))}
                                    size={26}
                                    touchSize={TOUCH_MIN}
                                    emptyColor={theme.textSecondary}
                                    accessibilityLabel={t(`mosqueReviews.criteria.${criterion}`)}
                                />
                            </View>
                        ))}
                        <View style={styles.features}>{MOSQUE_FEATURES.map(featureRow)}</View>
                        <Text style={[common.textStrong, common.mbXs]}>{t('mosqueReviews.comment')}</Text>
                        <TextInput
                            style={[common.input, styles.input]}
                            value={comment}
                            onChangeText={setComment}
                            placeholder={t('mosqueReviews.commentPlaceholder')}
                            placeholderTextColor={theme.textSecondary}
                            maxLength={MAX_COMMENT_LENGTH}
                            multiline
                            textAlignVertical="top"
                            accessibilityLabel={t('mosqueReviews.comment')}
                        />
                        <AppButton
                            title={t('mosqueReviews.save')}
                            onPress={() => onSave(rating, comment)}
                            disabled={!isRatingComplete(rating) || saving}
                            loading={saving}
                            style={styles.save}
                        />
                    </ScrollView>
                </View>
            </KeyboardAvoidingView>
        </SlidingModal>
    );
};

const createStyles = (_theme: Theme, _common: CommonStyles) =>
    StyleSheet.create({
        body: { paddingHorizontal: SPACING.lg, paddingTop: SPACING.sm },
        row: { marginBottom: SPACING.md },
        features: { marginTop: SPACING.md },
        segment: { minHeight: TOUCH_MIN },
        close: {
            width: TOUCH_MIN,
            height: TOUCH_MIN,
            marginVertical: -SPACING.sm,
            marginRight: -SPACING.sm,
            alignItems: 'center',
            justifyContent: 'center',
        },
        save: { minHeight: 48 },
        input: {
            minHeight: 90,
            maxHeight: 180,
            fontSize: FONT_SIZES.medium,
            marginBottom: SPACING.md,
        },
    });
