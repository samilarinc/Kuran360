import React, { useState } from 'react';
import { View, Text, TouchableOpacity, TextInput, ActivityIndicator, Modal, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, ChevronRight, Languages, Pause, Play } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { getJuzForPage, getJuzStartPage, TOTAL_JUZ, TOTAL_MUSHAF_PAGES } from '@/data/pageMapping';
import { SPACING } from '@/theme';
import { createStyles } from './index.styles';

// From this window width the translation button names the chosen translation beside its icon
const WIDE_BREAKPOINT = 600;
const JUZ_NUMBERS = Array.from({ length: TOTAL_JUZ }, (_, i) => i + 1);

interface MushafPagerProps {
    pageNumber: number;
    onGoToPage: (page: number) => void;
    /** Hidden while the audio bar below already plays this page and shows its play button */
    playHidden: boolean;
    playing: boolean;
    loading: boolean;
    onPlay: () => void;
    translationLabel: string;
    translationActive: boolean;
    onOpenTranslation: () => void;
}

/**
 * The page view's foot, set like a mushaf's: the folio (page number over its juz) in the middle between the page
 * turns, the next page on the left as in a mushaf, the translation on the outer left and the page's recitation
 * on the outer right. Tapping the folio opens a sheet to jump to a page or a juz.
 */
export const MushafPager: React.FC<MushafPagerProps> = ({
    pageNumber,
    onGoToPage,
    playHidden,
    playing,
    loading,
    onPlay,
    translationLabel,
    translationActive,
    onOpenTranslation,
}) => {
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { t } = useTranslation();
    const insets = useSafeAreaInsets();
    const wide = useWindowDimensions().width >= WIDE_BREAKPOINT;
    const [jumpVisible, setJumpVisible] = useState(false);
    const [pageInput, setPageInput] = useState('');

    const juz = getJuzForPage(pageNumber);
    const hasNext = pageNumber < TOTAL_MUSHAF_PAGES;
    const hasPrevious = pageNumber > 1;
    const translationA11y = t('quranPageScreen.translationLabel', { translation: translationLabel });

    const openJump = () => {
        setPageInput('');
        setJumpVisible(true);
    };
    const closeJump = () => setJumpVisible(false);
    const jumpTo = (page: number) => {
        closeJump();
        if (page !== pageNumber) onGoToPage(page);
    };
    const submitPage = () => {
        const parsed = parseInt(pageInput, 10);
        if (Number.isNaN(parsed)) return;
        jumpTo(Math.min(Math.max(parsed, 1), TOTAL_MUSHAF_PAGES));
    };

    return (
        <View style={styles.bar}>
            <View style={styles.row}>
                <View style={styles.side}>
                    <TouchableOpacity
                        style={[styles.iconButton, wide && styles.translationWide]}
                        onPress={onOpenTranslation}
                        accessibilityRole="button"
                        accessibilityLabel={translationA11y}
                    >
                        <Languages size={20} color={translationActive ? theme.accent : theme.textSecondary} />
                        {wide && (
                            <Text style={[styles.translationText, translationActive && styles.translationTextActive]} numberOfLines={1}>
                                {translationA11y}
                            </Text>
                        )}
                    </TouchableOpacity>
                </View>

                <View style={styles.center}>
                    <TouchableOpacity
                        style={[styles.iconButton, !hasNext && common.disabled]}
                        disabled={!hasNext}
                        onPress={() => onGoToPage(pageNumber + 1)}
                        accessibilityRole="button"
                        accessibilityLabel={t('quranPageScreen.nextPageA11y')}
                    >
                        <ChevronLeft size={24} color={theme.iconPrimary} />
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={styles.folio}
                        onPress={openJump}
                        accessibilityRole="button"
                        accessibilityLabel={t('quranPageScreen.folioA11y', { page: pageNumber, juz })}
                    >
                        <View style={styles.folioLine}>
                            <View style={styles.folioRule} />
                            <Text style={styles.folioNumber}>{pageNumber}</Text>
                            <View style={styles.folioRule} />
                        </View>
                        <Text style={styles.folioJuz} numberOfLines={1}>{t('quranPageScreen.juz', { number: juz })}</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[styles.iconButton, !hasPrevious && common.disabled]}
                        disabled={!hasPrevious}
                        onPress={() => onGoToPage(pageNumber - 1)}
                        accessibilityRole="button"
                        accessibilityLabel={t('quranPageScreen.previousPageA11y')}
                    >
                        <ChevronRight size={24} color={theme.iconPrimary} />
                    </TouchableOpacity>
                </View>

                <View style={[styles.side, styles.sideEnd]}>
                    {!playHidden && (
                        <TouchableOpacity
                            style={styles.playButton}
                            onPress={onPlay}
                            accessibilityRole="button"
                            accessibilityLabel={t(playing ? 'quranPageScreen.pause' : 'quranPageScreen.playPage')}
                        >
                            {loading ? (
                                <ActivityIndicator size="small" color={theme.headerText} />
                            ) : playing ? (
                                <Pause size={18} color={theme.headerText} fill={theme.headerText} />
                            ) : (
                                <Play size={18} color={theme.headerText} fill={theme.headerText} style={styles.playIcon} />
                            )}
                        </TouchableOpacity>
                    )}
                </View>
            </View>

            <Modal visible={jumpVisible} animationType="slide" transparent onRequestClose={closeJump}>
                <View style={common.sheetOverlay}>
                    <Pressable style={StyleSheet.absoluteFill} onPress={closeJump} accessibilityLabel={t('quranPageScreen.close')} />
                    <View style={[common.sheetContainer, { paddingBottom: SPACING.lg + insets.bottom }]}>
                        <View style={common.sheetHandle} />
                        <View style={[common.pickerHeader, styles.sheetHeader]}>
                            <Text style={common.pickerHeaderTitle}>{t('quranPageScreen.goToPage')}</Text>
                            <TouchableOpacity onPress={closeJump} style={common.pickerCloseButton} accessibilityRole="button" accessibilityLabel={t('quranPageScreen.close')}>
                                <Text style={common.pickerCloseButtonText}>✕</Text>
                            </TouchableOpacity>
                        </View>
                        <View style={styles.sheetBody}>
                            <View style={styles.pageField}>
                                <TextInput
                                    style={styles.pageInput}
                                    value={pageInput}
                                    onChangeText={text => setPageInput(text.replace(/[^0-9]/g, ''))}
                                    onSubmitEditing={submitPage}
                                    keyboardType="number-pad"
                                    returnKeyType="go"
                                    maxLength={3}
                                    placeholder={`1–${TOTAL_MUSHAF_PAGES}`}
                                    placeholderTextColor={theme.textSecondary}
                                    accessibilityLabel={t('quranPageScreen.pageNumberA11y')}
                                />
                                <TouchableOpacity
                                    style={[styles.goButton, !pageInput && common.disabled]}
                                    disabled={!pageInput}
                                    onPress={submitPage}
                                    accessibilityRole="button"
                                    accessibilityLabel={t('quranPageScreen.go')}
                                >
                                    <Text style={styles.goText}>{t('quranPageScreen.go')}</Text>
                                </TouchableOpacity>
                            </View>

                            <Text style={common.groupLabel}>{t('quranPageScreen.juzTitle')}</Text>
                            <View style={styles.juzGrid} accessibilityRole="radiogroup">
                                {JUZ_NUMBERS.map(number => {
                                    const active = number === juz;
                                    return (
                                        <TouchableOpacity
                                            key={number}
                                            style={[common.segment, styles.juzCell, active && common.segmentActive]}
                                            onPress={() => (active ? closeJump() : jumpTo(getJuzStartPage(number)))}
                                            accessibilityRole="radio"
                                            accessibilityState={{ selected: active }}
                                            accessibilityLabel={t('quranPageScreen.juz', { number })}
                                        >
                                            <Text style={[common.segmentText, styles.juzText, active && common.segmentTextActive]}>{number}</Text>
                                            {active && <View style={common.segmentGilding} />}
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>
                        </View>
                    </View>
                </View>
            </Modal>
        </View>
    );
};
