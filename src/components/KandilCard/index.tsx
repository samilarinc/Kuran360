import React, { forwardRef, useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { ARABIC_FONT_OPTIONS, TRANSLATION_FONT_FAMILY, TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';
import { buildBackdrop, ShareBackdropId } from '@/utils/shareBackdrops';
import { DARK_COLORS } from '@/theme';
import { RubElHizb } from '../RubElHizb';
import { ShareBackdrop, ShareMark } from '../ShareBackdrop';

export type KandilCardFormat = 'square' | 'story';

/** The picture each format is shared as */
export const KANDIL_CARD_SIZES: Record<KandilCardFormat, { width: number; height: number }> = {
    square: { width: 1080, height: 1080 },
    story: { width: 1080, height: 1920 },
};

export interface KandilCardProps {
    format: KandilCardFormat;
    backdrop: ShareBackdropId;
    /** The night's Arabic name */
    arabic?: string;
    name: string;
    message: string;
    /** Drawn in place of the ornament; `u` is the card's unit (a square is 400 wide) */
    middle?: (u: number) => React.ReactNode;
    /** Width it is drawn at on screen; everything scales with it */
    width: number;
}

const ARABIC_FONT = ARABIC_FONT_OPTIONS.find(f => f.id === 'amiri')!.boldFamily;
// The card is always dark (every background is), so it keeps the same colors in either app theme
const GOLD = DARK_COLORS.accent;
const TEXT = DARK_COLORS.featuredText;

const LONG_ARABIC = 14;

/** Longer messages get a smaller font so the card never overflows */
const wishSize = (length: number) => (length <= 50 ? 19 : length <= 90 ? 16 : length <= 130 ? 14 : 12);

/**
 * A kandil greeting card: the night's Arabic name in gold, a gilded star between rules, its name and the message,
 * over one of the share backgrounds. The story format adds the app's mark under the story app's top bar.
 */
export const KandilCard = forwardRef<View, KandilCardProps>(({ format, backdrop, arabic, name, message, middle, width }, ref) => {
    const size = KANDIL_CARD_SIZES[format];
    const height = (width * size.height) / size.width;
    const story = format === 'story';
    const textBottom = useMemo(() => buildBackdrop(backdrop, size.width, size.height, 'dark').textBottom, [backdrop, size.width, size.height]);
    // Sizes are designed for a 400-wide square and scale with the card
    const u = width / 400;
    const skyline = (1 - textBottom / size.height) * height;
    const bottom = story ? Math.max(skyline, height * 0.14) + 16 * u : Math.max(skyline * 0.85, 40 * u);
    const wish = wishSize(message.length) * u * (story ? 1.15 : 1);
    // A two-word attribute (Zü'l-celâli ve'l-ikrâm) is set smaller so it stays on the card
    const arabicScale = (story ? 1.2 : 1) * ((arabic?.length ?? 0) > LONG_ARABIC ? 0.7 : 1);
    const nameScale = (story ? 1.15 : 1) * (name.length > 18 ? 0.8 : 1);

    return (
        <View ref={ref} collapsable={false} style={[styles.card, { width, height }]}>
            <ShareBackdrop id={backdrop} width={size.width} height={size.height} displayWidth={width} displayHeight={height} mode="dark" />
            {story && (
                <View style={[styles.mark, { top: height * 0.135 }]}>
                    <ShareMark size={(60 / 1080) * width} color={GOLD} />
                    <Text allowFontScaling={false} style={[styles.address, { fontSize: (26 / 1080) * width, marginTop: (14 / 1080) * width }]}>kuran360.com</Text>
                </View>
            )}
            <View style={[styles.body, { paddingTop: story ? height * 0.24 : 36 * u, paddingBottom: bottom, paddingHorizontal: 28 * u }]}>
                {!!arabic && (
                    <Text allowFontScaling={false} style={[styles.arabic, { fontSize: 40 * u * arabicScale, lineHeight: 76 * u * arabicScale }]}>{arabic}</Text>
                )}
                {middle ? middle(u) : (
                    <View style={[styles.ornament, { marginVertical: 12 * u }]}>
                        <View style={[styles.rule, { width: 34 * u }]} />
                        <View style={{ marginHorizontal: 8 * u }}>
                            <RubElHizb size={11 * u} color={GOLD} fill={GOLD} />
                        </View>
                        <View style={[styles.rule, { width: 34 * u }]} />
                    </View>
                )}
                <Text allowFontScaling={false} style={[styles.name, { fontSize: 28 * u * nameScale, lineHeight: 36 * u * nameScale }]}>{name}</Text>
                {!!message && (
                    <Text allowFontScaling={false} style={[styles.wish, { fontSize: wish, lineHeight: wish * 1.5, marginTop: 14 * u, paddingHorizontal: 8 * u }]}>{message}</Text>
                )}
            </View>
            {!story && (
                // Over a skyline the address moves to the top, clear of the lit windows
                <Text allowFontScaling={false} style={[styles.foot, { fontSize: 13 * u }, skyline > 0 ? { top: 16 * u } : { bottom: 16 * u }]}>kuran360.com</Text>
            )}
        </View>
    );
});

KandilCard.displayName = 'KandilCard';

const styles = StyleSheet.create({
    card: {
        overflow: 'hidden',
        backgroundColor: DARK_COLORS.background,
    },
    mark: {
        position: 'absolute',
        left: 0,
        right: 0,
        alignItems: 'center',
    },
    address: {
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        letterSpacing: 0.5,
        color: GOLD,
    },
    body: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    arabic: {
        fontFamily: ARABIC_FONT,
        textAlign: 'center',
        color: GOLD,
        textShadowColor: 'rgba(0,0,0,0.5)',
        textShadowRadius: 10,
    },
    ornament: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    rule: {
        height: 1.5,
        backgroundColor: GOLD,
    },
    name: {
        fontFamily: TRANSLATION_FONT_FAMILY,
        textAlign: 'center',
        color: TEXT,
        textShadowColor: 'rgba(0,0,0,0.5)',
        textShadowRadius: 10,
    },
    wish: {
        fontFamily: TRANSLATION_FONT_FAMILY,
        fontStyle: 'italic',
        textAlign: 'center',
        color: TEXT,
        textShadowColor: 'rgba(0,0,0,0.5)',
        textShadowRadius: 10,
    },
    foot: {
        position: 'absolute',
        left: 0,
        right: 0,
        textAlign: 'center',
        fontWeight: '600',
        letterSpacing: 1,
        color: GOLD,
    },
});
