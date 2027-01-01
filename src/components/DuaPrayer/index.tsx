import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft } from 'lucide-react-native';
import { ScrollView } from '@/components/Scrollable';
import { ARABIC_FONT_OPTIONS, TRANSLATION_FONT_FAMILY, TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { FONT_SIZES, SPACING, Theme, TOUCH } from '@/theme';

const KEEP_AWAKE_TAG = 'dua-prayer';
const AMIN = 'آمِين';
const AMIN_FONT = ARABIC_FONT_OPTIONS.find(f => f.id === 'amiri')!.boldFamily;
/** With more duas than this the marks on the thread would touch each other, so only the thread is left */
const MAX_MARKS = 24;

const sizeFor = (topic: string) => {
    if (topic.length <= 70) return FONT_SIZES.xxlarge;
    return topic.length <= 220 ? FONT_SIZES.xlarge : FONT_SIZES.large;
};

export interface PrayerDua {
    id: string;
    person: string;
    topic: string;
}

interface DuaPrayerProps {
    duas: PrayerDua[];
    /** Where to begin in `duas` */
    start: number;
    /** A dua was said: the reader moved on from it */
    onSaid: (id: string) => void;
    onClose: () => void;
}

/** The list for open hands: one dua at a time on a full screen that stays on, each tap moving to the next, Âmin at the end */
export const DuaPrayer: React.FC<DuaPrayerProps> = ({ duas, start, onSaid, onClose }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const insets = useSafeAreaInsets();
    // A sync arriving meanwhile must not move the dua being read
    const [order] = useState(duas);
    const [at, setAt] = useState(start);
    // Android copies the status bar's icon color into a modal as it opens, so the light icons are set one step before
    const [open, setOpen] = useState(false);
    useEffect(() => setOpen(true), []);

    useEffect(() => {
        // Browsers without a wake lock refuse
        const active = activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => { });
        return () => { void active.then(() => deactivateKeepAwake(KEEP_AWAKE_TAG)).catch(() => { }); };
    }, []);

    const dua = order.at(at);
    const gone = dua ? at / Math.max(1, order.length - 1) : 1;
    const next = () => {
        if (!dua) return;
        onSaid(dua.id);
        setAt(at + 1);
    };

    return (
        <>
            <StatusBar barStyle="light-content" />
            <Modal visible={open} animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
                <View
                    style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}
                >
                    <TouchableOpacity style={styles.back} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('common.close')}>
                        <ChevronLeft size={26} color={theme.featuredText} />
                    </TouchableOpacity>
                    <View style={styles.page}>
                        <View style={styles.thread} pointerEvents="none">
                            <View style={styles.threadLine} />
                            <View style={[styles.threadLine, styles.threadGilded, { height: `${gone * 100}%` }]} />
                            {order.length <= MAX_MARKS && order.map((item, i) => (
                                <View key={item.id} style={[common.diamondMark, styles.mark, i < at && styles.markGilded]} />
                            ))}
                        </View>
                        <ScrollView key={at} style={common.flex1} contentContainerStyle={styles.scroll}>
                            <Pressable style={styles.words} onPress={next} disabled={!dua} accessibilityLiveRegion="polite">
                                {dua ? (
                                    <>
                                        <Text style={styles.person}>{dua.person}</Text>
                                        <Text style={[styles.topic, { fontSize: sizeFor(dua.topic), lineHeight: sizeFor(dua.topic) * 1.4 }]}>{dua.topic}</Text>
                                    </>
                                ) : (
                                    <Text style={styles.amin} accessibilityLabel={t('duaListScreen.amin')}>{AMIN}</Text>
                                )}
                            </Pressable>
                        </ScrollView>
                    </View>
                    <View style={styles.footer}>
                        <TouchableOpacity style={[styles.step, at === 0 && styles.stepOff]} onPress={() => setAt(at - 1)} disabled={at === 0} accessibilityRole="button">
                            <Text style={styles.stepText}>{t('duaListScreen.previous')}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.step} onPress={dua ? next : () => setAt(0)} accessibilityRole="button">
                            <Text style={styles.stepText}>{t(dua ? 'duaListScreen.next' : 'duaListScreen.fromStart')}</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
        </>
    );
};

const THREAD_WIDTH = 12;
const LINE_WIDTH = 2;

const createStyles = (theme: Theme) => StyleSheet.create({
    screen: {
        flex: 1,
        backgroundColor: theme.featured,
    },
    back: {
        width: TOUCH.min,
        height: TOUCH.min,
        marginLeft: SPACING.xs,
        alignItems: 'center',
        justifyContent: 'center',
    },
    page: {
        flex: 1,
        flexDirection: 'row',
        gap: SPACING.lg,
        width: '100%',
        maxWidth: 720,
        alignSelf: 'center',
        paddingHorizontal: SPACING.lg,
        paddingVertical: SPACING.sm,
    },
    thread: {
        width: THREAD_WIDTH,
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    threadLine: {
        position: 'absolute',
        top: 0,
        left: (THREAD_WIDTH - LINE_WIDTH) / 2,
        width: LINE_WIDTH,
        height: '100%',
        backgroundColor: theme.featuredIcon + '4D',
    },
    threadGilded: {
        backgroundColor: theme.featuredIcon,
    },
    mark: {
        borderColor: theme.featuredIcon,
        backgroundColor: theme.featured,
    },
    markGilded: {
        backgroundColor: theme.featuredIcon,
    },
    scroll: {
        flexGrow: 1,
    },
    words: {
        flexGrow: 1,
        justifyContent: 'center',
        gap: SPACING.md,
    },
    person: {
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        fontSize: FONT_SIZES.xlarge,
        color: theme.featuredIcon,
    },
    topic: {
        fontFamily: TRANSLATION_FONT_FAMILY,
        color: theme.featuredText,
    },
    amin: {
        fontFamily: AMIN_FONT,
        fontSize: 64,
        lineHeight: 110,
        textAlign: 'center',
        color: theme.featuredIcon,
    },
    footer: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        width: '100%',
        maxWidth: 720,
        alignSelf: 'center',
        paddingHorizontal: SPACING.md,
        paddingBottom: SPACING.sm,
    },
    step: {
        minHeight: TOUCH.min,
        justifyContent: 'center',
        paddingHorizontal: SPACING.sm,
    },
    stepOff: {
        opacity: 0.3,
    },
    stepText: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        color: theme.featuredText,
    },
});
