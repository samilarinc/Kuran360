import React, { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Share2, X } from 'lucide-react-native';
import { ScrollView } from '@/components/Scrollable';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { KandilCard, KandilCardFormat, KandilCardProps, KANDIL_CARD_SIZES } from '@/components/KandilCard';
import { ShareBackdropPicker } from '@/components/ShareBackdropPicker';
import { ShareBackdropId } from '@/utils/shareBackdrops';
import { captureAndShareCard } from '@/utils/shareImage';
import { RADIUS, SPACING, Theme } from '@/theme';

interface CardShareSheetProps {
    visible: boolean;
    onClose: () => void;
    /** What the card says: the Arabic, a title under it and a line of text */
    arabic?: string;
    title: string;
    message: string;
    /** Drawn between the Arabic and the title in place of the ornament */
    middle?: KandilCardProps['middle'];
    /** The picture's file name, without extension */
    fileName: string;
}

/** A full-screen preview of a text card with its format and background to pick, shared as a picture (Esmaül Hüsna, a month's fasts) */
export const CardShareSheet: React.FC<CardShareSheetProps> = ({ visible, onClose, arabic, title, message, middle, fileName }) => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const cardRef = useRef<View>(null);
    const [format, setFormat] = useState<KandilCardFormat>('square');
    const [backdrop, setBackdrop] = useState<ShareBackdropId>('night');
    const [cardWidth, setCardWidth] = useState(0);
    const [sharing, setSharing] = useState(false);
    const output = KANDIL_CARD_SIZES[format];

    const share = async () => {
        if (!cardRef.current || sharing) return;
        setSharing(true);
        try {
            await captureAndShareCard(cardRef, cardWidth, output, `${fileName}.png`);
        } catch (error: any) {
            if (error?.name !== 'AbortError') Alert.alert(t('common.error'), t('share.failed'));
        } finally {
            setSharing(false);
        }
    };

    return (
        <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
            <SafeAreaView style={common.container}>
                <View style={styles.top}>
                    <Text style={styles.heading}>{t('share.cardTitle')}</Text>
                    <TouchableOpacity onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel={t('common.close')}>
                        <X size={24} color={theme.textSecondary} />
                    </TouchableOpacity>
                </View>
                <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
                    <View
                        style={[styles.cardShot, format === 'story' && styles.cardShotStory]}
                        onLayout={e => setCardWidth(Math.round(e.nativeEvent.layout.width))}
                    >
                        {cardWidth > 0 && (
                            <View style={styles.cardClip}>
                                <KandilCard ref={cardRef} format={format} backdrop={backdrop} arabic={arabic} name={title} message={message} middle={middle} width={cardWidth} />
                            </View>
                        )}
                    </View>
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
                                        {t(key === 'square' ? 'share.cardSquare' : 'share.cardStory')}
                                    </Text>
                                    {active && <View style={common.segmentGilding} />}
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                    <View style={common.mbMd}>
                        <ShareBackdropPicker selected={backdrop} onSelect={setBackdrop} width={output.width} height={output.height} mode="dark" />
                    </View>
                    <TouchableOpacity
                        style={[common.button, common.buttonPrimary, styles.shareButton, sharing && common.disabled]}
                        onPress={share}
                        disabled={sharing}
                        accessibilityRole="button"
                    >
                        {sharing ? <ActivityIndicator size="small" color={theme.headerText} /> : <Share2 size={18} color={theme.headerText} />}
                        <Text style={common.buttonTextPrimary}>{t('share.cardShare')}</Text>
                    </TouchableOpacity>
                </ScrollView>
            </SafeAreaView>
        </Modal>
    );
};

const createStyles = (theme: Theme, _common: CommonStyles) => StyleSheet.create({
    top: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: SPACING.lg,
        paddingVertical: SPACING.sm,
    },
    heading: {
        fontSize: 18,
        fontWeight: '700',
        color: theme.text,
    },
    close: {
        width: 44,
        height: 44,
        alignItems: 'center',
        justifyContent: 'center',
    },
    content: {
        width: '100%',
        maxWidth: 640,
        alignSelf: 'center',
        padding: SPACING.lg,
    },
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
    shareButton: {
        flexDirection: 'row',
        gap: SPACING.sm,
        alignSelf: 'center',
    },
});
