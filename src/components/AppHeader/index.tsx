import React, { useMemo, useState } from 'react';
import { Platform, View, Text, StyleSheet, StatusBar, TouchableOpacity, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ThemeToggle, LanguageSelector, HeaderNavButtons, FontSizeToggle, HeaderMenu } from '@msarinc/ui';
import { useTheme } from '@/contexts/ThemeContext';
import { FONT_SIZES, SPACING, Theme, TOUCH } from '@/theme';
import { HeaderReciterButton } from '@/components/HeaderReciterButton';
import { ReciterPickerModal } from '@/components/ReciterPickerModal';
import { HeaderIconButton } from '@/components/HeaderIconButton';
import { useBugReport } from '@/contexts/BugReportContext';
import { Bug, ChevronDown, Info, Settings } from 'lucide-react-native';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { useStatusAreaColor } from '@/contexts/StatusAreaContext';
import { screenLinkProps } from '@/navigation/webLinks';
import { guideOfScreen, guideTarget, openGuide } from '@/services/guide';

const LANGUAGES = [
    { code: 'tr', label: 'Türkçe' },
    { code: 'en', label: 'English' },
];

/** Below this width the right-side controls fold into a single slide-down button. */
const MENU_BREAKPOINT = 640;
// Round header buttons (HeaderIconButton and the @msarinc/ui toggles) and the gap between them
const HEADER_BUTTON_SIZE = 36;
const HEADER_BUTTON_GAP = 8;

/** Inside the slide-down menu the controls stack vertically, so switch known ones to their narrow forms. */
const toMenuForm = (node: React.ReactNode, menuProps: Record<string, unknown>, type: React.ElementType) =>
    React.isValidElement(node) && node.type === type ? React.cloneElement(node, menuProps) : node;

interface AppHeaderProps {
    title?: string;
    /** Makes the title a button with a small chevron, e.g. to pick what the screen shows */
    onTitlePress?: () => void;
    titleAccessibilityLabel?: string;
    subtitle?: string;
    large?: boolean;
    showBackButton?: boolean;
    onBackPress?: () => void;
    showHomeButton?: boolean;
    onHomePress?: () => void;
    fontSizeToggle?: React.ReactNode;
    /** Screen-specific buttons placed after the font size toggle (e.g. HeaderIconButton) */
    extraControls?: React.ReactNode;
    /** The reciter picker, for screens that recite verses */
    showReciter?: boolean;
    /** False inside full-screen modals: the settings button would navigate behind the modal */
    showControls?: boolean;
    /** Blends the header with a screen's own background; the status bar area takes it too */
    backgroundColor?: string;
    /** Title and subtitle color on a custom background */
    foregroundColor?: string;
    /** Status bar icon style on a custom background */
    statusBarStyle?: 'light-content' | 'dark-content';
}

export const AppHeader: React.FC<AppHeaderProps> = ({
    title,
    onTitlePress,
    titleAccessibilityLabel,
    subtitle,
    large = false,
    showBackButton = false,
    onBackPress,
    showHomeButton = false,
    onHomePress,
    fontSizeToggle,
    extraControls,
    showReciter = false,
    showControls = true,
    backgroundColor,
    foregroundColor,
    statusBarStyle,
}) => {
    const { theme } = useTheme();
    const { t, i18n } = useTranslation();
    const styles = useMemo(() => createStyles(theme, large, !!subtitle, backgroundColor, foregroundColor), [theme, large, subtitle, backgroundColor, foregroundColor]);
    useStatusAreaColor(backgroundColor);
    const themeToggleLabels = {
        system: t('themeToggle.system'),
        light: t('themeToggle.light'),
        dark: t('themeToggle.dark'),
        lightsOut: t('themeToggle.lightsOut'),
        accessibilityLabel: (current: string, next: string) => t('themeToggle.accessibilityLabel', { current, next }),
    };
    const { width } = useWindowDimensions();
    const useMenu = width < MENU_BREAKPOINT;
    const [reciterPickerVisible, setReciterPickerVisible] = useState(false);
    const { openBugReport } = useBugReport();
    const { goToSettings, currentEntry } = useNavigationHelpers();
    // Televisions have no tours (see GuideTour)
    const guide = Platform.isTV ? null : guideOfScreen(currentEntry.screen);

    // The side buttons are absolutely positioned, so the centered title reserves the wider side's width on both sides
    const navButtonCount = (showBackButton ? 1 : 0) + (showHomeButton ? 1 : 0);
    const leftInset = navButtonCount > 0 ? navButtonCount * HEADER_BUTTON_SIZE + (navButtonCount - 1) * HEADER_BUTTON_GAP + HEADER_BUTTON_GAP : 0;
    // Folded into one menu button on narrow screens; otherwise font size, extra control and reciter (optional), language, theme, settings and bug report
    const rightButtonCount = !showControls ? 0 : (guide ? 1 : 0) + (useMenu ? 1 : 4 + (fontSizeToggle ? 1 : 0) + (extraControls ? 1 : 0) + (showReciter ? 1 : 0));
    const rightInset = rightButtonCount * (HEADER_BUTTON_SIZE + HEADER_BUTTON_GAP);
    const sideInset = Math.max(leftInset, rightInset);

    const fontSizeControl = useMenu ? toMenuForm(fontSizeToggle, { vertical: true }, FontSizeToggle) : fontSizeToggle;

    const controls = (
        <>
            {fontSizeControl}
            {extraControls}
            {showReciter && <HeaderReciterButton onPress={() => setReciterPickerVisible(true)} />}
            <LanguageSelector
                compact
                value={i18n.language}
                languages={LANGUAGES}
                onChange={(code: string) => i18n.changeLanguage(code)}
            />
            <ThemeToggle compact includeSystem labels={themeToggleLabels} />
            <HeaderIconButton icon={Settings} accessibilityLabel={t('mainScreen.menu.settings')} onPress={goToSettings} linkProps={screenLinkProps} />
            <HeaderIconButton icon={Bug} accessibilityLabel={t('bugReport.title')} onPress={openBugReport} />
        </>
    );

    return (
        <View style={styles.header}>
            {!!backgroundColor && !!statusBarStyle && <StatusBar barStyle={statusBarStyle} backgroundColor={backgroundColor} />}
            {/* Left Buttons: Back & Home */}
            {(showBackButton || showHomeButton) && (
                <View style={styles.leftButton}>
                    <HeaderNavButtons
                        showBack={showBackButton}
                        onBackPress={onBackPress}
                        showHome={showHomeButton}
                        onHomePress={onHomePress}
                        labels={{
                            back: t('header.backButton'),
                            home: t('header.homeButton'),
                        }}
                    />
                </View>
            )}

            {/* Right Buttons */}
            {showControls && (
                <View style={styles.rightButtons}>
                    {/* Beside the menu, not in it, so every screen shows it */}
                    {guide && <HeaderIconButton icon={Info} accessibilityLabel={t('guide.open')} onPress={() => openGuide(guide)} />}
                    <View ref={guideTarget('header-controls')} collapsable={false} style={styles.controlRow}>
                        {useMenu ? (
                            <HeaderMenu accessibilityLabel={t('header.menu')}>{controls}</HeaderMenu>
                        ) : controls}
                    </View>
                </View>
            )}

            <View style={[styles.contentContainer, { marginHorizontal: sideInset }]}>
                {!!title && !onTitlePress && (
                    <Text style={styles.title} numberOfLines={2}>
                        {title}
                    </Text>
                )}
                {!!title && !!onTitlePress && (
                    <TouchableOpacity
                        style={styles.titleButton}
                        onPress={onTitlePress}
                        activeOpacity={0.6}
                        accessibilityRole="button"
                        accessibilityLabel={titleAccessibilityLabel ?? title}
                    >
                        <Text style={[styles.title, styles.titleButtonText]} numberOfLines={2}>{title}</Text>
                        <ChevronDown size={16} color={foregroundColor ?? theme.accent} strokeWidth={2.5} />
                    </TouchableOpacity>
                )}
                {!!subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
            </View>

            {/* Kept outside HeaderMenu so the modal receives touches even when the controls are folded into the menu */}
            {showReciter && <ReciterPickerModal visible={reciterPickerVisible} onClose={() => setReciterPickerVisible(false)} />}
        </View>
    );
};

const createStyles = (theme: Theme, large: boolean, hasSubtitle: boolean, backgroundColor?: string, foregroundColor?: string) => StyleSheet.create({
    header: {
        backgroundColor: backgroundColor ?? theme.headerBackground,
        borderBottomWidth: backgroundColor ? 0 : StyleSheet.hairlineWidth,
        borderBottomColor: theme.border,
        paddingVertical: large ? SPACING.md : SPACING.xs,
        paddingHorizontal: SPACING.md,
        alignItems: 'center',
        position: 'relative',
        minHeight: large ? 64 : 48,
        justifyContent: 'center',
    },
    title: {
        fontSize: large ? FONT_SIZES.xxlarge - 4 : FONT_SIZES.large - 2,
        lineHeight: large ? FONT_SIZES.xxlarge + 4 : FONT_SIZES.large + 2,
        fontWeight: '600',
        color: foregroundColor ?? theme.headerForeground,
        marginBottom: hasSubtitle ? 2 : 0,
        textAlign: 'center',
    },
    // Its height reaches over the header's own padding, so the bar stays as low as with a plain title
    titleButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: SPACING.xs,
        minHeight: TOUCH.min,
        maxWidth: '100%',
        marginVertical: hasSubtitle ? 0 : -SPACING.xs,
        paddingHorizontal: SPACING.sm,
    },
    titleButtonText: {
        flexShrink: 1,
        marginBottom: 0,
    },
    subtitle: {
        fontSize: FONT_SIZES.small,
        color: foregroundColor ?? theme.textSecondary,
        textAlign: 'center',
    },
    leftButton: {
        position: 'absolute',
        left: SPACING.md,
        top: 0,
        bottom: 0,
        justifyContent: 'center',
        zIndex: 1,
    },
    rightButtons: {
        position: 'absolute',
        right: SPACING.md,
        top: 0,
        bottom: 0,
        flexDirection: 'row',
        alignItems: 'center',
        gap: HEADER_BUTTON_GAP,
        zIndex: 1,
    },
    controlRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.xs,
    },
    contentContainer: {
        alignItems: 'center',
        alignSelf: 'stretch',
    },
});
