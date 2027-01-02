import { StyleSheet, Platform, Dimensions } from 'react-native';
import { createBaseStyles, SHADOW } from '@msarinc/ui';
import { SPACING, FONT_SIZES, RADIUS, Theme } from './index';
import { TRANSLATION_FONT_FAMILY } from '@/constants/fonts';

const { width: screenWidth, height: screenHeight } = Dimensions.get('window');
const PICKER_RADIO = 18;

/**
 * App-wide style kit: the generic @msarinc/ui base styles plus the few
 * QuranApp-specific pieces (Arabic text, picker modals, compact cards).
 * Read it through `useTheme().common` instead of recreating it per component.
 */
export const createCommonStyles = (theme: Theme) => {
    const base = createBaseStyles({
        background: theme.background,
        surface: theme.cardBackground,
        text: theme.text,
        textMuted: theme.textSecondary,
        primary: theme.primary,
        onPrimary: theme.headerText,
        border: theme.border,
    });

    return StyleSheet.create({
        ...base,

        infoCard: {
            ...base.sectionCard,
            borderRadius: RADIUS.lg,
        },
        sectionCardCompact: {
            ...base.sectionCard,
            padding: SPACING.md,
        },
        compactInput: {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderWidth: 1,
            borderRadius: RADIUS.sm,
            padding: 10,
            color: theme.text,
            marginBottom: SPACING.sm,
        },

        arabicText: {
            fontSize: FONT_SIZES.arabic,
            lineHeight: FONT_SIZES.arabic * 1.5,
            textAlign: 'right',
            color: theme.text,
            fontWeight: '600',
            writingDirection: 'rtl',
        },
        // Translation ("meal") and tafsir body text: a reading serif, so the human-language text reads as a book next to the Arabic.
        // No fontWeight: the serif is bundled in fixed weights, and Android drops a custom family when asked for another weight.
        mealText: {
            fontFamily: TRANSLATION_FONT_FAMILY,
            fontSize: FONT_SIZES.translation + 1,
            lineHeight: (FONT_SIZES.translation + 1) * 1.6,
            color: theme.text,
            textAlign: 'left',
        },
        // Word-by-word translation chips (Verse, QuranPageScreen)
        wordItem: {
            backgroundColor: theme.surface,
            paddingVertical: SPACING.xs,
            paddingHorizontal: SPACING.xs,
            borderRadius: RADIUS.sm,
            borderWidth: 1,
            borderColor: 'transparent', // keeps chips the same size as wordItemWithRoot, which has a visible border
            minWidth: 60,
            alignItems: 'center',
        },
        // Word chip that can be tapped to open its root (only words that have one)
        wordItemWithRoot: {
            backgroundColor: theme.primary + '15',
            borderWidth: 1,
            borderColor: theme.primary + '40',
        },
        wordArabic: {
            fontSize: FONT_SIZES.small,
            color: theme.text,
            fontWeight: '600',
            textAlign: 'center',
            writingDirection: 'rtl',
        },
        wordTranslation: {
            fontSize: FONT_SIZES.small - 2,
            color: theme.textSecondary,
            textAlign: 'center',
        },
        // Small icon + label buttons in a wrapping row (ImagePreviewModal, VerseVideoActions)
        actionButtonRow: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: SPACING.sm,
        },
        actionButton: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: SPACING.md,
            paddingVertical: SPACING.sm,
            borderRadius: RADIUS.sm,
            minWidth: 100,
            gap: SPACING.xs,
            backgroundColor: theme.cardBackground,
        },
        actionButtonText: {
            fontSize: FONT_SIZES.small,
            fontWeight: '500',
            color: theme.text,
        },
        timeSeparator: {
            marginHorizontal: SPACING.sm,
            color: theme.text,
            fontSize: 18,
            fontWeight: '700',
        },

        modalOverlayDark: {
            ...base.modalOverlay,
            backgroundColor: 'rgba(0,0,0,0.9)',
        },
        // Fixed-size centered box for picker/selector modals
        modalContainerCentered: {
            backgroundColor: theme.cardBackground,
            borderRadius: RADIUS.md,
            width: Math.min(screenWidth * 0.9, 420),
            maxHeight: screenHeight * 0.8,
            ...SHADOW.md,
        },

        // Picker modal chrome (GoToVerseModal, TranslationPickerModal, ...)
        pickerOverlay: {
            ...base.modalOverlay,
            backgroundColor: 'transparent',
            padding: 0,
        },
        pickerList: {
            // Not flex: 1 (basis 0): inside a container sized only by maxHeight the list would collapse to nothing
            flexGrow: 1,
            flexShrink: 1,
            padding: SPACING.sm,
        },
        pickerOption: {
            padding: SPACING.md,
            marginVertical: SPACING.xs,
            borderRadius: RADIUS.sm,
            backgroundColor: theme.background,
            borderWidth: 1,
            borderColor: 'transparent',
        },
        pickerOptionSelected: {
            backgroundColor: theme.primary + '10',
            borderColor: theme.primary + '30',
        },
        pickerHeader: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: SPACING.md,
            borderBottomWidth: 1,
            borderBottomColor: theme.background,
        },
        pickerHeaderTitle: {
            fontSize: FONT_SIZES.large,
            fontWeight: 'bold',
            color: theme.primary,
        },
        pickerCloseButton: {
            padding: SPACING.xs,
            borderRadius: 4,
        },
        pickerCloseButtonText: {
            fontSize: FONT_SIZES.large,
            color: theme.textSecondary,
            fontWeight: 'bold',
        },
        pickerSearchContainer: {
            padding: SPACING.md,
            borderBottomWidth: 1,
            borderBottomColor: theme.background,
        },
        pickerSearchInputContainer: {
            flexDirection: 'row',
            alignItems: 'center',
            borderWidth: 1,
            borderColor: theme.textSecondary + '40',
            borderRadius: RADIUS.sm,
            paddingHorizontal: SPACING.sm,
            paddingVertical: SPACING.sm,
            backgroundColor: theme.background,
        },
        pickerSearchInput: {
            flex: 1,
            fontSize: FONT_SIZES.medium,
            color: theme.text,
            paddingVertical: Platform.OS === 'ios' ? SPACING.xs : 0,
        },
        pickerClearButton: {
            padding: SPACING.xs,
        },
        // A labelled group of rows in one rounded card (main menu sections, data management)
        groupLabel: {
            ...base.sectionLabel,
            marginBottom: SPACING.sm,
            marginLeft: SPACING.xs,
        },
        // A group label with one action on its right (Edit, Refresh); the label sits inside, so it drops its own margin
        groupHeader: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: SPACING.sm,
            marginBottom: SPACING.sm,
            marginLeft: SPACING.xs,
        },
        groupHeaderLabel: {
            ...base.sectionLabel,
            flex: 1,
        },
        groupHeaderAction: {
            fontSize: FONT_SIZES.small,
            fontWeight: '600',
            color: theme.iconPrimary,
            padding: SPACING.xs,
        },
        // A thumbnail's watched share: a gilded strip along its bottom. The picture's frame clips it, so it stays square
        thumbFrame: {
            borderRadius: RADIUS.sm,
            overflow: 'hidden',
        },
        thumbStrip: {
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: 3,
            backgroundColor: 'rgba(0,0,0,0.35)',
        },
        thumbStripFill: {
            height: '100%',
            backgroundColor: theme.featuredIcon,
        },
        // The one bold mark on an empty screen: the featured green tile with its gilded icon
        featuredMark: {
            width: 64,
            height: 64,
            borderRadius: RADIUS.lg,
            alignSelf: 'center',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.featured,
            borderWidth: 1,
            borderColor: theme.featuredBorder,
        },
        groupCard: {
            borderRadius: RADIUS.lg,
            borderWidth: 1,
            overflow: 'hidden',
            backgroundColor: theme.cardBackground,
            borderColor: theme.border,
            ...SHADOW.sm,
        },
        // A row of a list card (common.groupCard): at least 56 high, its content spaced in a line; rows after the first add the divider
        listRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.sm,
            minHeight: 56,
            paddingHorizontal: SPACING.md,
            paddingVertical: SPACING.sm,
        },
        listRowDivider: {
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: theme.border,
        },
        // Separate cards read as one list: rows joined into a single card like groupCard, the first with its top corners
        // rounded and its top border, the others with a hairline on top, the last with its bottom corners and border
        joinedRow: {
            paddingHorizontal: SPACING.lg,
            paddingVertical: SPACING.md,
            backgroundColor: theme.cardBackground,
            borderLeftWidth: 1,
            borderRightWidth: 1,
            borderColor: theme.border,
        },
        joinedRowFirst: {
            borderTopWidth: 1,
            borderTopLeftRadius: RADIUS.lg,
            borderTopRightRadius: RADIUS.lg,
        },
        joinedRowDivider: {
            borderTopWidth: StyleSheet.hairlineWidth,
        },
        joinedRowLast: {
            borderBottomWidth: 1,
            borderBottomLeftRadius: RADIUS.lg,
            borderBottomRightRadius: RADIUS.lg,
        },
        // The gold diamond that marks a kandil night (the three months path and list); give it a border color and fill
        diamondMark: {
            width: 10,
            height: 10,
            borderWidth: 1.5,
            transform: [{ rotate: '45deg' }],
        },
        // Radio circle for single-choice picker rows (VerseModelManager, TafsirSettingsSection)
        pickerRadio: {
            width: PICKER_RADIO,
            height: PICKER_RADIO,
            borderRadius: PICKER_RADIO / 2,
            borderWidth: 2,
            borderColor: theme.border,
            alignItems: 'center',
            justifyContent: 'center',
        },
        pickerRadioSelected: {
            borderColor: theme.primary,
        },
        pickerRadioDot: {
            width: PICKER_RADIO / 2,
            height: PICKER_RADIO / 2,
            borderRadius: PICKER_RADIO / 4,
            backgroundColor: theme.primary,
        },
        // Lines under a picker row's title, lined up with the title past the radio
        pickerRadioIndented: {
            marginLeft: PICKER_RADIO + SPACING.sm,
            marginTop: SPACING.xs,
        },

        // A numbered tile in a grid of the Quran's parts (hatim juz, offline reciter downloads): empty on the card
        // color, filled ink green when done, partCellBar along its bottom while under way
        partCell: {
            backgroundColor: theme.cardBackground,
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: theme.border,
            justifyContent: 'center',
            alignItems: 'center',
            padding: SPACING.xs,
            ...SHADOW.sm,
        },
        partCellBar: {
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
        },

        // Full-width segmented control: the chosen segment is filled ink green with a gilded rule under its label
        segmented: {
            flexDirection: 'row',
            padding: 3,
            gap: 3,
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: theme.border,
            backgroundColor: theme.cardBackground,
        },
        segment: {
            flex: 1,
            minHeight: 40,
            paddingHorizontal: SPACING.sm,
            borderRadius: RADIUS.sm,
            alignItems: 'center',
            justifyContent: 'center',
        },
        segmentActive: {
            backgroundColor: theme.featured,
        },
        segmentText: {
            fontSize: FONT_SIZES.small,
            fontWeight: '600',
            textAlign: 'center',
            color: theme.textSecondary,
        },
        segmentTextActive: {
            color: theme.featuredText,
        },
        segmentGilding: {
            position: 'absolute',
            bottom: 5,
            width: 18,
            height: 2,
            borderRadius: 1,
            backgroundColor: theme.featuredIcon,
        },

        // Plain words to choose from, a gilded rule under the chosen one (ChoiceWord)
        choices: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            columnGap: SPACING.lg,
        },
        choice: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.xs + 2,
            minHeight: 44,
        },
        choiceText: {
            fontSize: FONT_SIZES.medium,
            color: theme.textSecondary,
        },
        choiceTextChosen: {
            fontWeight: '600',
            color: theme.text,
        },
        choiceRule: {
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 8,
            height: 2,
            borderRadius: 1,
            backgroundColor: theme.accent,
        },

        // Bottom sheet: slides up from the bottom edge, for choosing from a longer list
        // Inside SlidingModal, which draws the backdrop
        sheetOverlay: {
            flex: 1,
            justifyContent: 'flex-end',
        },
        sheetContainer: {
            maxHeight: screenHeight * 0.8,
            width: '100%',
            maxWidth: 560,
            alignSelf: 'center',
            backgroundColor: theme.cardBackground,
            borderTopLeftRadius: RADIUS.lg,
            borderTopRightRadius: RADIUS.lg,
            paddingBottom: SPACING.lg,
            ...SHADOW.md,
        },
        sheetHandle: {
            alignSelf: 'center',
            width: 36,
            height: 4,
            borderRadius: 2,
            marginTop: SPACING.sm,
            backgroundColor: theme.border,
        },

        // Extended floating action button: a screen's main "add" action, bottom right over its list or map.
        // Lists under it need common.fabClearance so their last row can scroll out from under it.
        fab: {
            position: 'absolute',
            right: SPACING.lg,
            bottom: SPACING.lg,
            height: 52,
            paddingLeft: SPACING.md,
            paddingRight: SPACING.lg,
            gap: SPACING.sm,
            flexDirection: 'row',
            borderRadius: RADIUS.md,
            justifyContent: 'center',
            alignItems: 'center',
            ...SHADOW.md,
            zIndex: 100,
            backgroundColor: theme.featured,
            borderWidth: 1,
            borderColor: theme.featuredBorder,
        },
        fabText: {
            fontSize: FONT_SIZES.medium,
            fontWeight: '600',
            color: theme.featuredText,
        },
        fabClearance: {
            paddingBottom: 96,
        },

        // Rows of a list that read as one card: side borders on every row, hairlines between them, the card's ends on
        // the first and last (pass index === 0 / index === length - 1)
        listCardCell: {
            backgroundColor: theme.cardBackground,
            borderColor: theme.border,
            borderLeftWidth: 1,
            borderRightWidth: 1,
            borderTopWidth: StyleSheet.hairlineWidth,
        },
        listCardCellFirst: {
            borderTopWidth: 1,
            borderTopLeftRadius: RADIUS.lg,
            borderTopRightRadius: RADIUS.lg,
        },
        listCardCellLast: {
            borderBottomWidth: 1,
            borderBottomLeftRadius: RADIUS.lg,
            borderBottomRightRadius: RADIUS.lg,
        },
    });
};

export type CommonStyles = ReturnType<typeof createCommonStyles>;
