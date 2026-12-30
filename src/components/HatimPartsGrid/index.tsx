import React from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme, CommonStyles, useThemedStyles } from '@/contexts/ThemeContext';
import { SPACING, FONT_SIZES, Theme } from '@/theme';
import { HatimPart } from '@/types';
import { ProgressBar } from '@/components/ProgressBar';
import { guideTarget } from '@/services/guide';

interface HatimPartsGridProps {
    parts: HatimPart[];
    availableWidth: number;
    numColumns: number;
    partItemWidth: number;
    numberFontSize: number;
    claimantFontSize: number;
    currentUserId?: string;
    currentUserDisplayName?: string | null;
    actionLoading: number | null;
    onPartPress: (part: HatimPart) => void;
}

export const HatimPartsGrid: React.FC<HatimPartsGridProps> = ({
    parts,
    availableWidth,
    partItemWidth,
    numberFontSize,
    claimantFontSize,
    currentUserId,
    currentUserDisplayName,
    actionLoading,
    onPartPress,
}) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);

    return (
        <View style={[styles.gridContainer, { width: availableWidth + SPACING.md }]}>
            <View style={styles.grid}>
                {parts.map((part) => {
                    // Someone else's part sits on the grey text color, so its writing takes the page color to stay readable in every theme
                    const takenByOther = !!part.claimedById && !part.isCompleted && part.claimedById !== currentUserId;
                    const onColor = takenByOther ? theme.background : theme.headerText;
                    const claimant = part.claimedById === currentUserId ? (currentUserDisplayName || t('hatimDetailScreen.me')) : (part.claimedByName || t('hatimDetailScreen.available'));
                    const state = part.isCompleted ? `${claimant}, ${t('hatimDetailScreen.statusCompleted')}` : claimant;
                    return (
                    <TouchableOpacity
                        key={part.partNumber}
                        ref={part.partNumber === 1 ? guideTarget('hatim-detail-part') : undefined}
                        style={[
                            styles.partItem,
                            {
                                backgroundColor: part.isCompleted
                                    ? theme.primary
                                    : part.claimedById
                                        ? (part.claimedById === currentUserId ? theme.accent : theme.textSecondary)
                                        : theme.cardBackground,
                                // An explicit square: aspectRatio inside a wrapping row makes Yoga reserve more height than the tiles take
                                width: partItemWidth,
                                height: partItemWidth,
                            }
                        ]}
                        onPress={() => onPartPress(part)}
                        disabled={actionLoading === part.partNumber}
                        accessibilityRole="button"
                        accessibilityLabel={t('hatimDetailScreen.partA11y', { number: part.partNumber, state })}
                    >
                        {actionLoading === part.partNumber ? (
                            <ActivityIndicator size="small" color={onColor} />
                        ) : (
                            <>
                                <Text style={[styles.partNumber, { color: part.claimedById ? onColor : theme.text, fontSize: numberFontSize }]}>
                                    {part.partNumber}
                                </Text>
                                <Text style={[styles.partClaimant, { color: part.claimedById ? onColor + 'CC' : theme.textSecondary, fontSize: claimantFontSize }]} numberOfLines={1}>
                                    {claimant}
                                </Text>
                                {part.claimedById && !part.isCompleted && (
                                    <ProgressBar
                                        progress={((part.pagesRead || 0) / (part.totalPages || 20)) * 100}
                                        height={4}
                                        trackColor={onColor + '33'}
                                        fillColor={onColor}
                                        style={common.partCellBar}
                                    />
                                )}
                            </>
                        )}
                    </TouchableOpacity>
                );
                })}
            </View>
        </View>
    );
};

const createStyles = (_theme: Theme, common: CommonStyles) => {

    return StyleSheet.create({
        gridContainer: {
            width: '100%',
            alignSelf: 'center',
        },
        grid: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'center',
        },
        partItem: {
            ...common.partCell,
            marginBottom: SPACING.md,
            marginRight: SPACING.md / 2,
            marginLeft: SPACING.md / 2,
        },
        partNumber: {
            fontSize: FONT_SIZES.xlarge,
            fontWeight: '700',
        },
        partClaimant: {
            fontSize: 10,
            marginTop: 4,
        },
    });
};
