import React, { useRef, useState } from 'react';
import { View, Text, TouchableOpacity, TextInput, Platform, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { BookOpenText, ChevronRight, CircleDot, Share2 } from 'lucide-react-native';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { AppHeader } from '@/components/AppHeader';
import { ARABIC_FONT_OPTIONS, TRANSLATION_FONT_FAMILY } from '@/constants/fonts';
import { KandilCard, KandilCardFormat, KANDIL_CARD_SIZES } from '@/components/KandilCard';
import { ShareBackdropPicker } from '@/components/ShareBackdropPicker';
import { ShareBackdropId } from '@/utils/shareBackdrops';
import { SPECIAL_DAYS, SpecialDayId } from '@/utils/hijriCalendar';
import { getSurahNameByNumber } from '@/utils/surahName';
import { nextKandil, seasonFor } from '@/services/threeMonths';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';
import { screenLinkProps } from '@/navigation/webLinks';

interface KandilScreenProps {
    navigation: any;
    id: SpecialDayId;
}

/** Verses read on the night, as [surah, verse] */
const VERSES: Partial<Record<SpecialDayId, [number, number][]>> = {
    miraj: [[17, 1], [53, 13]],
    qadr: [[97, 1], [44, 3]],
};

/** The duas shown on a night: the Kadir night dua (Tirmizî, Daavât 84) and the one the Prophet made when Recep began (Ahmed b. Hanbel, Müsned, I, 259) */
const DUAS: Partial<Record<SpecialDayId, { arabic: string; prefix: string }>> = {
    regaib: { arabic: 'اللَّهُمَّ بَارِكْ لَنَا فِي رَجَبٍ وَشَعْبَانَ وَبَلِّغْنَا رَمَضَانَ', prefix: 'threeMonthsDua' },
    qadr: { arabic: 'اللَّهُمَّ إِنَّكَ عَفُوٌّ تُحِبُّ الْعَفْوَ فَاعْفُ عَنِّي', prefix: 'qadrDua' },
};

const ARABIC_FONT = ARABIC_FONT_OPTIONS.find(f => f.id === 'amiri')!.boldFamily;

/** A captured card goes out as a picture: the share sheet on phones, Web Share or a download in the browser */
const shareImage = async (uri: string, fileName: string) => {
    if (Platform.OS !== 'web') {
        if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png' });
        return;
    }
    const blob = await (await fetch(uri)).blob();
    const file = new File([blob], fileName, { type: 'image/png' });
    const nav = globalThis.navigator as Navigator | undefined;
    if (nav?.canShare?.({ files: [file] })) {
        await nav.share({ files: [file] });
        return;
    }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(link.href);
};

/** One kandil night: what it is, its verses, its dua, a dhikr to keep, and a greeting card to send */
export const KandilScreen: React.FC<KandilScreenProps> = ({ navigation, id }) => {
    const { t, i18n } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { goToSurahVerse } = useNavigationHelpers();
    const cardRef = useRef<View>(null);
    const [sharing, setSharing] = useState(false);
    // The card goes out as a post (square) or a 9:16 story, on one of the share backgrounds
    const [format, setFormat] = useState<KandilCardFormat>('square');
    const [backdrop, setBackdrop] = useState<ShareBackdropId>('night');
    const [cardWidth, setCardWidth] = useState(0);
    const output = KANDIL_CARD_SIZES[format];
    // The card's message: one of the night's ready wishes, or the user's own
    // A night without ready wishes makes t() return its key as a string, which must not be indexed or mapped
    const wishesRaw = t(`threeMonths.wishes.${id}`, { returnObjects: true });
    const wishes: string[] = Array.isArray(wishesRaw) ? (wishesRaw as string[]) : [];
    const [wish, setWish] = useState<number | 'own'>(wishes.length ? 0 : 'own');
    const [own, setOwn] = useState('');
    const message = wish === 'own' ? own.trim() : (wishes[wish] ?? '');
    const def = SPECIAL_DAYS.find(d => d.id === id);
    const name = t(`specialDays.names.${id}`);
    // In season the night of this year; otherwise the next time it comes
    const kandil = seasonFor()?.kandils.find(k => k.id === id) ?? nextKandil(id);
    const locale = i18n.language === 'en' ? 'en-US' : 'tr-TR';

    const share = async () => {
        if (!cardRef.current || sharing) return;
        setSharing(true);
        try {
            // react-native-web has no findNodeHandle, so the browser draws the card's own DOM node
            // Drawn at the shared picture's own size (1080 wide), whatever size the card has on screen
            const uri = Platform.OS === 'web'
                ? (await (await import('html2canvas')).default(cardRef.current as unknown as HTMLElement, { backgroundColor: null, scale: output.width / cardWidth })).toDataURL('image/png')
                : await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile', width: output.width, height: output.height });
            await shareImage(uri, `${id}.png`);
        } catch (error: any) {
            if (error?.name !== 'AbortError') Alert.alert(t('common.error'), t('share.failed'));
        } finally {
            setSharing(false);
        }
    };

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={name}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />
            <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
                {/* The night: its evening, then what it is */}
                <View style={styles.intro}>
                    {kandil && (
                        <View style={styles.whenRow}>
                            <View style={styles.whenMark} />
                            <Text style={styles.when}>
                                {t('threeMonths.evening', {
                                    date: kandil.startDate.toLocaleDateString(locale, { day: 'numeric', month: 'long', weekday: 'long' }),
                                })}
                            </Text>
                        </View>
                    )}
                    <Text style={styles.about}>{t(`threeMonths.about.${id}`)}</Text>
                </View>

                {/* Verses of the night, opened in the reader */}
                {VERSES[id] && (
                    <>
                        <Text style={common.groupLabel}>{t('threeMonths.verses')}</Text>
                        <View style={[common.groupCard, common.mbLg]}>
                            {VERSES[id]!.map(([surah, verse], i) => (
                                <TouchableOpacity
                                    key={`${surah}:${verse}`}
                                    style={[styles.row, i > 0 && styles.rowDivider]}
                                    onPress={() => goToSurahVerse(surah, verse - 1)}
                                    {...screenLinkProps}
                                    accessibilityRole="button"
                                >
                                    <BookOpenText size={20} color={theme.iconPrimary} />
                                    <Text style={[common.textStrong, common.flex1]}>
                                        {t('threeMonths.verseRef', { surah: getSurahNameByNumber(t, surah), verse })}
                                    </Text>
                                    <ChevronRight size={18} color={theme.textSecondary} />
                                </TouchableOpacity>
                            ))}
                        </View>
                    </>
                )}

                {DUAS[id] && (
                    <>
                        <Text style={common.groupLabel}>{t(`threeMonths.${DUAS[id]!.prefix}Title`)}</Text>
                        <View style={[styles.dua, common.mbLg]}>
                            <Text style={styles.duaArabic}>{DUAS[id]!.arabic}</Text>
                            <Text style={styles.duaReading}>{t(`threeMonths.${DUAS[id]!.prefix}Reading`)}</Text>
                            <Text style={styles.duaMeaning}>{t(`threeMonths.${DUAS[id]!.prefix}Meaning`)}</Text>
                        </View>
                    </>
                )}

                <View style={[common.groupCard, common.mbLg]}>
                    <TouchableOpacity style={styles.row} onPress={() => navigation.navigate('Zikirmatik')} accessibilityRole="button" {...screenLinkProps}>
                        <CircleDot size={20} color={theme.accent} />
                        <Text style={[common.textStrong, common.flex1]}>{t('threeMonths.dhikr')}</Text>
                        <ChevronRight size={18} color={theme.textSecondary} />
                    </TouchableOpacity>
                </View>

                {/* The greeting card: what is shown is what gets sent */}
                <Text style={styles.sectionTitle}>{t('threeMonths.cardTitle')}</Text>
                <View
                    style={[styles.cardShot, format === 'story' && styles.cardShotStory]}
                    onLayout={e => setCardWidth(Math.round(e.nativeEvent.layout.width))}
                >
                    {cardWidth > 0 && (
                        <View style={styles.cardClip}>
                            <KandilCard
                                ref={cardRef}
                                format={format}
                                backdrop={backdrop}
                                arabic={def?.ar}
                                name={name}
                                message={message}
                                width={cardWidth}
                            />
                        </View>
                    )}
                </View>

                {/* Post or story, and the background */}
                <View style={[common.segmented, common.mbSm]} accessibilityRole="tablist">
                    {(['square', 'story'] as const).map(key => {
                        const active = format === key;
                        return (
                            <TouchableOpacity
                                key={key}
                                style={[common.segment, active && common.segmentActive]}
                                onPress={() => setFormat(key)}
                                activeOpacity={0.8}
                                accessibilityRole="tab"
                                accessibilityState={{ selected: active }}
                            >
                                <Text style={[common.segmentText, active && common.segmentTextActive]}>
                                    {t(key === 'square' ? 'threeMonths.cardSquare' : 'threeMonths.cardStory')}
                                </Text>
                                {active && <View style={common.segmentGilding} />}
                            </TouchableOpacity>
                        );
                    })}
                </View>
                <View style={common.mbMd}>
                    <ShareBackdropPicker
                        selected={backdrop}
                        onSelect={setBackdrop}
                        width={output.width}
                        height={output.height}
                        mode="dark"
                    />
                </View>

                {/* Which message goes on it */}
                <View style={[common.groupCard, common.mbMd]} accessibilityRole="radiogroup">
                    {[...wishes.map((text, i) => ({ key: i as number | 'own', text })), { key: 'own' as const, text: t('threeMonths.cardOwn') }]
                        .map(({ key, text }, i) => {
                            const selected = wish === key;
                            return (
                                <TouchableOpacity
                                    key={String(key)}
                                    style={[styles.wishRow, i > 0 && styles.rowDivider]}
                                    onPress={() => setWish(key)}
                                    accessibilityRole="radio"
                                    accessibilityState={{ selected }}
                                >
                                    <View style={[common.pickerRadio, selected && common.pickerRadioSelected]}>
                                        {selected && <View style={common.pickerRadioDot} />}
                                    </View>
                                    <Text style={[styles.wishText, key === 'own' && styles.wishOwn]}>{text}</Text>
                                </TouchableOpacity>
                            );
                        })}
                    {wish === 'own' && (
                        <TextInput
                            style={[common.input, styles.ownInput]}
                            value={own}
                            onChangeText={setOwn}
                            placeholder={t('threeMonths.cardOwnPlaceholder')}
                            placeholderTextColor={theme.textSecondary}
                            maxLength={160}
                            multiline
                            autoFocus
                            accessibilityLabel={t('threeMonths.cardOwn')}
                        />
                    )}
                </View>
                <TouchableOpacity
                    style={[common.button, common.buttonPrimary, styles.shareButton, sharing && common.disabled]}
                    onPress={share}
                    disabled={sharing}
                    accessibilityRole="button"
                >
                    {sharing ? <ActivityIndicator size="small" color={theme.headerText} /> : <Share2 size={18} color={theme.headerText} />}
                    <Text style={common.buttonTextPrimary}>{t('threeMonths.cardShare')}</Text>
                </TouchableOpacity>
            </ScrollView>
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    content: {
        width: '100%',
        maxWidth: 640,
        alignSelf: 'center',
        paddingHorizontal: SPACING.lg,
        paddingTop: SPACING.md,
        paddingBottom: SPACING.xl,
    },
    intro: {
        paddingTop: SPACING.sm,
        marginBottom: SPACING.xl,
    },
    whenRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        marginBottom: SPACING.md,
    },
    // The same gold diamond that marks a kandil night on the three months path
    whenMark: {
        width: 7,
        height: 7,
        backgroundColor: theme.accent,
        transform: [{ rotate: '45deg' }],
    },
    when: {
        fontSize: FONT_SIZES.small + 1,
        fontWeight: '600',
        letterSpacing: 0.2,
        color: theme.accent,
    },
    about: {
        fontFamily: TRANSLATION_FONT_FAMILY,
        fontSize: 21,
        lineHeight: 33,
        color: theme.text,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        minHeight: 56,
        paddingHorizontal: SPACING.md,
        paddingVertical: SPACING.sm,
    },
    rowDivider: {
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: theme.border,
    },
    meta: {
        fontSize: FONT_SIZES.small,
        color: theme.textSecondary,
    },
    dua: {
        padding: SPACING.lg,
        borderRadius: RADIUS.md,
        backgroundColor: theme.cardBackground,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: theme.border,
        gap: SPACING.sm,
    },
    duaArabic: {
        fontFamily: ARABIC_FONT,
        fontSize: 26,
        lineHeight: 50,
        textAlign: 'center',
        writingDirection: 'rtl',
        color: theme.text,
    },
    duaReading: {
        ...common.text,
        fontStyle: 'italic',
        textAlign: 'center',
        color: theme.textSecondary,
    },
    duaMeaning: {
        fontFamily: TRANSLATION_FONT_FAMILY,
        fontSize: 16,
        lineHeight: 25,
        textAlign: 'center',
        color: theme.text,
    },
    // The card is drawn by KandilCard at the width this box gets
    cardShot: {
        alignSelf: 'center',
        width: '100%',
        maxWidth: 420,
        marginBottom: SPACING.md,
    },
    cardShotStory: {
        maxWidth: 300,
    },
    cardClip: {
        borderRadius: RADIUS.lg,
        overflow: 'hidden',
    },
    sectionTitle: {
        fontFamily: TRANSLATION_FONT_FAMILY,
        fontSize: 22,
        lineHeight: 30,
        color: theme.text,
        marginTop: SPACING.sm,
        marginBottom: SPACING.md,
    },
    wishRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.md,
        paddingHorizontal: SPACING.md,
        paddingVertical: SPACING.md,
    },
    wishText: {
        flex: 1,
        fontFamily: TRANSLATION_FONT_FAMILY,
        fontSize: 15,
        lineHeight: 22,
        color: theme.text,
    },
    wishOwn: {
        fontFamily: undefined,
        fontWeight: '600',
    },
    ownInput: {
        marginHorizontal: SPACING.md,
        marginBottom: SPACING.md,
        minHeight: 72,
        textAlignVertical: 'top',
    },
    shareButton: {
        flexDirection: 'row',
        gap: SPACING.sm,
        alignSelf: 'center',
    },
});
