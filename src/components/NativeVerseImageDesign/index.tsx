import React from 'react';
import {
    View,
    Text,
} from 'react-native';
import { VerseShareData, ImageSize } from '@/types';
import { useThemedStyles } from '@/contexts/ThemeContext';
import { useSettings } from '@/contexts/SettingsContext';
import { getVerseLabel } from '@/utils/verseRange';
import { getShareImagePalette } from '@/utils/verseImageGenerator';
import { buildBackdrop, isTallFormat, MARK_ASPECT, ShareBackdropId } from '@/utils/shareBackdrops';
import { computeStoryLayout, estimateWrap } from '@/utils/storyLayout';
import { TRANSLATION_FONT_FAMILY, TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';
import { RubElHizb } from '../RubElHizb';
import { ShareBackdrop, ShareMark } from '../ShareBackdrop';
import { createStyles } from './index.styles';

interface NativeVerseImageDesignProps {
    verseData: VerseShareData;
    themeMode: 'light' | 'dark';
    size: ImageSize;
    /** Bundled font-family for the Arabic text; system font when omitted. */
    arabicFontFamily?: string;
    /** A+/A- multiplier from the preview screen. */
    fontScale?: number;
    /** Background drawing; plain is the app's page */
    backdrop?: ShareBackdropId;
}

export const NativeVerseImageDesign: React.FC<NativeVerseImageDesignProps> = ({
    verseData,
    themeMode,
    size,
    arabicFontFamily,
    fontScale = 1,
    backdrop = 'plain',
}) => {
    const { settings } = useSettings();
    const styles = useThemedStyles(createStyles);
    const isDark = themeMode === 'dark';
    const { arabicText, translation } = verseData;

    const palette = getShareImagePalette(isDark ? 'dark' : 'light', backdrop);
    const scene = buildBackdrop(backdrop, size.width, size.height, themeMode);
    const plain = backdrop === 'plain';
    const label = getVerseLabel(verseData, settings.verseNumberStyle);
    const arabicFamily = arabicFontFamily ? [styles.arabicTextCustomFont, { fontFamily: arabicFontFamily }] : null;

    if (isTallFormat(size.width, size.height)) {
        const text = { arabic: arabicText, translation: `\u201C${translation}\u201D`, reference: label };
        const layout = computeStoryLayout(text, size.width, size.height, scene.textBottom, fontScale, estimateWrap(text));
        const o = layout.ornament;
        return (
            <View style={[styles.story, { width: size.width, height: size.height, backgroundColor: palette.background }]}>
                {plain ? (
                    <View style={[styles.innerBorder, styles.storyFrame, { borderColor: palette.gilding }]} pointerEvents="none" />
                ) : (
                    <ShareBackdrop id={backdrop} width={size.width} height={size.height} mode={themeMode} />
                )}
                {/* The app's mark and address, below the story app's top bar */}
                <View style={[styles.storyMark, { top: layout.mark.top }]}>
                    <ShareMark size={layout.mark.size} color={palette.gilding} />
                    <Text allowFontScaling={false} style={[styles.storyMarkLabel, { color: palette.footerText, fontSize: layout.mark.labelSize, marginTop: (layout.mark.labelY - layout.mark.top) - layout.mark.size * MARK_ASPECT - layout.mark.labelSize * 0.6, fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD }]}>
                        kuran360.com
                    </Text>
                </View>
                {/* The verse block, centred in the free space */}
                <View style={[styles.storyContent, { top: layout.content.top, height: layout.content.bottom - layout.content.top, paddingHorizontal: (size.width - layout.content.maxWidth) / 2 }]}>
                    <Text allowFontScaling={false} style={[
                        styles.arabicText,
                        !plain && styles.onDarkShadow,
                        { color: palette.text, fontSize: layout.arabic.size, lineHeight: layout.arabic.lineHeight },
                        arabicFamily,
                    ]}>
                        {arabicText}
                    </Text>
                    <View style={[styles.ornament, { marginVertical: o.y - layout.arabic.top - layout.arabic.lines.length * layout.arabic.lineHeight - o.size }]}>
                        <View style={[styles.ornamentRule, { width: o.rule, backgroundColor: palette.gilding }]} />
                        <View style={{ marginHorizontal: o.size * 0.6 }}>
                            <RubElHizb size={o.size * 2.4} color={palette.gilding} fill={palette.gilding} />
                        </View>
                        <View style={[styles.ornamentRule, { width: o.rule, backgroundColor: palette.gilding }]} />
                    </View>
                    <Text allowFontScaling={false} style={[
                        styles.storyTranslation,
                        !plain && styles.onDarkShadow,
                        { color: palette.translation, fontSize: layout.translation.size, lineHeight: layout.translation.lineHeight, fontFamily: TRANSLATION_FONT_FAMILY },
                    ]}>
                        {text.translation}
                    </Text>
                    <Text allowFontScaling={false} style={[
                        styles.storyReference,
                        !plain && styles.onDarkShadow,
                        { color: palette.accent, fontSize: layout.reference.size, marginTop: layout.reference.size * 1.4, fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD },
                    ]}>
                        {label}
                    </Text>
                </View>
            </View>
        );
    }

    // Calculate scaling based on target size vs base size (800x600)
    const scale = Math.sqrt((size.width * size.height) / (800 * 600));

    // Dynamic Font Sizes: shrink with text length so multi-verse ranges still fit
    const lengthFactor = (length: number, threshold: number) =>
        length > threshold ? Math.max(0.3, Math.sqrt(threshold / length)) : 1;
    const arabicFontSize = Math.max(12, Math.min(96, 36 * scale * lengthFactor(arabicText.length, 150) * fontScale));
    const translationFontSize = Math.max(10, Math.min(48, 18 * scale * lengthFactor(translation.length, 200) * fontScale));
    const uiScale = 1 + (fontScale - 1) * 0.4;
    const titleFontSize = 22 * scale * uiScale;
    const footerFontSize = 14 * scale * uiScale;

    return (
        <View style={[
            styles.container,
            {
                width: size.width,
                height: size.height,
                backgroundColor: palette.background,
                padding: 40 * scale
            }
        ]}>
            {plain ? (
                <>
                    {/* Outer Border */}
                    <View style={[styles.outerBorder, { borderColor: palette.border }]} pointerEvents="none" />

                    {/* Inner Decorative Border */}
                    <View style={[styles.innerBorder, { borderColor: palette.gilding, margin: 15 * scale }]} pointerEvents="none" />
                </>
            ) : (
                <ShareBackdrop id={backdrop} width={size.width} height={size.height} mode={themeMode} />
            )}

            {/* Content Container */}
            <View style={[styles.content, { marginBottom: Math.max(0, size.height - scene.textBottom - 40 * scale) }]}>
                {/* Title */}
                <View style={styles.titleContainer}>
                    <Text allowFontScaling={false} style={[styles.title, { color: palette.accent, fontSize: titleFontSize }]}>
                        {label}
                    </Text>
                    <View style={[styles.titleLine, { backgroundColor: palette.gilding, width: Math.min(300, size.width * 0.4) }]} />
                </View>

                {/* Arabic Text */}
                <View style={styles.textBlock}>
                    <Text allowFontScaling={false} style={[
                        styles.arabicText,
                        !plain && styles.onDarkShadow,
                        {
                            color: palette.text,
                            fontSize: arabicFontSize,
                            lineHeight: arabicFontSize * 1.6
                        },
                        // Custom families carry their own weight; fontWeight would make Android fall back to the system font
                        arabicFamily,
                    ]}>
                        {arabicText}
                    </Text>
                </View>

                {/* Gap */}
                <View style={{ height: 30 * scale }} />

                {/* Translation */}
                <View style={styles.textBlock}>
                    <Text allowFontScaling={false} style={[
                        styles.translationText,
                        !plain && styles.onDarkShadow,
                        {
                            color: palette.translation,
                            fontSize: translationFontSize,
                            lineHeight: translationFontSize * 1.4
                        }
                    ]}>
                        "{translation}"
                    </Text>
                </View>
            </View>

            {/* Footer */}
            <View style={styles.footer}>
                <Text allowFontScaling={false} style={[styles.footerText, { color: palette.footerText, fontSize: footerFontSize }]}>
                    kuran360.com
                </Text>
            </View>
        </View>
    );
};
