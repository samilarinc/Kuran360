import React from 'react';
import { View, Text, TouchableOpacity, Modal, Image, Platform, Alert } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import ViewShot, { captureRef } from 'react-native-view-shot';
import { Sun, Moon, RefreshCw, Download, Copy, ExternalLink, BookOpen, Share2 } from 'lucide-react-native';
import { NativeVerseImageDesign } from '../NativeVerseImageDesign';
import { PlatformIcon } from '../PlatformIcon';
import { ImageSizePicker } from '../ImageSizePicker';
import { ShareBackdropPicker } from '../ShareBackdropPicker';
import { VerseVideoActions } from '../VerseVideoActions';

// Web globals
declare const window: any;
declare const navigator: any;
declare const ClipboardItem: any;
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { VerseShareData, ImageSize, IconSpec } from '@/types';
import { ShareService, SharePlatform } from '@/utils/shareUtils';
import { getDefaultImageSize } from '@/utils/imageSizes';
import { useSettings } from '@/contexts/SettingsContext';
import { getVerseLabel } from '@/utils/verseRange';
import { isTallFormat, ShareBackdropId } from '@/utils/shareBackdrops';
import { ARABIC_FONT_OPTIONS, DEFAULT_IMAGE_FONT_ID, getFontOption, getArabicFontFamily } from '@/constants/fonts';
import { createStyles } from './index.styles';

interface ImagePreviewModalProps {
    isVisible: boolean;
    onClose: () => void;
    imageUrl: string;
    verseData: VerseShareData;
    /** Theme and size the incoming image was generated with, so the controls start in sync. */
    initialThemeMode?: 'light' | 'dark';
    initialSize?: ImageSize;
}

export const ImagePreviewModal: React.FC<ImagePreviewModalProps> = ({
    isVisible,
    onClose,
    imageUrl,
    verseData,
    initialThemeMode = 'light',
    initialSize,
}) => {
    const { t } = useTranslation();
    const { settings } = useSettings();
    const [selectedFontId, setSelectedFontId] = React.useState(settings.imageArabicFont ?? DEFAULT_IMAGE_FONT_ID);
    const [fontScale, setFontScale] = React.useState(1.0);
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const [currentImage, setCurrentImage] = React.useState(imageUrl);
    const [mode, setMode] = React.useState<'light' | 'dark'>(initialThemeMode);
    const [selectedSize, setSelectedSize] = React.useState<ImageSize>(initialSize ?? getDefaultImageSize());
    const [isGenerating, setIsGenerating] = React.useState(false);
    const [backdrop, setBackdrop] = React.useState<ShareBackdropId>('plain');
    const viewShotRef = React.useRef<any>(null);
    const sharingRef = React.useRef(false);
    const selectedFont = getFontOption(selectedFontId);
    // A new image from ShareModal: reset controls to the options it was generated with
    React.useEffect(() => {
        setCurrentImage(imageUrl);
        if (!imageUrl) return;
        setMode(initialThemeMode);
        if (initialSize) setSelectedSize(initialSize);
        setSelectedFontId(settings.imageArabicFont ?? DEFAULT_IMAGE_FONT_ID);
        setFontScale(1.0);
        setBackdrop('plain');
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [imageUrl]);

    const regenerateImage = async (themeMode: 'light' | 'dark', size: ImageSize, fontId?: string, scale?: number, nextBackdrop?: ShareBackdropId) => {
        const useFontId = fontId ?? selectedFontId;
        const useScale = scale ?? fontScale;
        const useBackdrop = nextBackdrop ?? backdrop;
        const fontOption = getFontOption(useFontId);
        // Bundled via expo-font and loaded before the app renders (see App.tsx), so it's
        // already available here - no runtime font loading needed.
        const fontCss = getArabicFontFamily(fontOption);
        setIsGenerating(true);

        try {
            if (Platform.OS === 'web') {
                const img = await ShareService.generateVerseImageForSharing(verseData, {
                    themeMode,
                    size,
                    arabicFontCss: fontCss,
                    fontScale: useScale,
                    backdrop: useBackdrop,
                });
                if (img) {
                    setCurrentImage(img);
                    setMode(themeMode);
                    setSelectedSize(size);
                    setBackdrop(useBackdrop);
                }
            } else {
                // Wait for state updates to reflect in NativeVerseImageDesign
                setMode(themeMode);
                setSelectedSize(size);
                setBackdrop(useBackdrop);

                // Wait a bit for the hidden view to re-render with new props
                setTimeout(async () => {
                    try {
                        if (!viewShotRef.current) {
                            throw new Error('ViewShot ref is not attached');
                        }
                        const uri = await captureRef(viewShotRef.current, {
                            format: 'png',
                            quality: 0.9,
                        });
                        setCurrentImage(uri);
                    } catch (error) {
                        console.error('Native capture error:', error);
                        Alert.alert(t('common.error'), t('share.imageCreateFailed'));
                    }
                    setIsGenerating(false);
                }, 150);
                return; // Early return because of setTimeout
            }
        } catch (error) {
            console.error('Resim yeniden oluşturma hatası:', error);
            Alert.alert(t('common.error'), t('share.imageCreateFailedRetry'));
        }
        setIsGenerating(false);
    };

    const handleDownload = () => {
        if (Platform.OS === 'web') {
            ShareService.downloadImageAsBlob(currentImage, verseData);
        } else {
            Alert.alert(t('common.info'), t('share.saveHint'));
        }
    };

    const handleCopy = async () => {
        try {
            if (Platform.OS === 'web' && navigator.clipboard && navigator.clipboard.write) {
                const response = await fetch(currentImage);
                const blob = await response.blob();
                await navigator.clipboard.write([
                    new ClipboardItem({
                        [blob.type]: blob
                    })
                ]);
                Alert.alert(t('common.success'), t('share.imageCopied'));
            } else {
                Alert.alert(t('common.info'), t('share.modernBrowsersOnly'));
            }
        } catch (error) {
            console.error('Kopyalama hatası:', error);
            Alert.alert(t('common.error'), t('share.imageCopyFailed'));
        }
    };

    const handleOpenInNewTab = () => {
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
            window.open(currentImage, '_blank');
        }
    };

    const handlePlatformShare = async (platformId: string) => {
        if (isGenerating || sharingRef.current) return;
        sharingRef.current = true;
        try {
            if (platformId === 'generic') await ShareService.shareVerseImage(currentImage, verseData);
            else await ShareService.shareToSocialPlatform(platformId as SharePlatform, currentImage, verseData);
        } finally {
            sharingRef.current = false;
        }
    };

    const platforms: Array<{ id: string; name: string; icon: IconSpec }> = [
        { id: 'whatsapp', name: 'WhatsApp', icon: { kind: 'brand', name: 'whatsapp' } },
        { id: 'twitter', name: 'Twitter/X', icon: { kind: 'brand', name: 'x-twitter' } },
        { id: 'telegram', name: 'Telegram', icon: { kind: 'brand', name: 'telegram' } },
        { id: 'facebook', name: 'Facebook', icon: { kind: 'brand', name: 'facebook' } },
        { id: 'generic', name: t('share.otherApps'), icon: { kind: 'lucide', Icon: Share2 } },
    ];

    return (
        <Modal
            visible={isVisible}
            transparent={true}
            animationType="fade"
            onRequestClose={onClose}
        >
            <View style={styles.overlay}>
                <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.container}>
                    <View style={styles.modal}>

                        {/* Header */}
                        <View style={common.modalHeader}>
                            <Text style={common.modalHeaderTitle}>
                                {t('share.previewTitle')}
                            </Text>
                            <TouchableOpacity onPress={onClose} style={common.modalCloseButton}>
                                <Text style={common.modalCloseButtonText}>
                                    ✕
                                </Text>
                            </TouchableOpacity>
                        </View>

                        <ScrollView style={common.flex1} showsVerticalScrollIndicator={false}>

                            {/* Image Preview */}
                            <View style={styles.imageContainer}>
                                <Image
                                    source={{ uri: currentImage }}
                                    style={[styles.image, isTallFormat(selectedSize.width, selectedSize.height) && styles.imageTall]}
                                    resizeMode="contain"
                                />
                            </View>

                            {/* Font Selection */}
                            <View style={styles.controlSection}>
                                <Text style={[common.textStrong, common.mbSm]}>{t('share.font')}</Text>
                                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.sizeScrollView}>
                                    <View style={styles.sizeRow}>
                                        {ARABIC_FONT_OPTIONS.map(font => {
                                            const isSelected = selectedFontId === font.id;
                                            return (
                                                <TouchableOpacity
                                                    key={font.id}
                                                    disabled={isGenerating}
                                                    style={[
                                                        styles.sizeButton,
                                                        isSelected && common.buttonPrimary,
                                                    ]}
                                                    onPress={() => {
                                                        setSelectedFontId(font.id);
                                                        void regenerateImage(mode, selectedSize, font.id, fontScale);
                                                    }}
                                                >
                                                    <Text style={[
                                                        styles.fontLabelAr, isSelected && common.buttonTextPrimary,
                                                        { fontFamily: getArabicFontFamily(font) },
                                                    ]}>
                                                        {font.labelAr}
                                                    </Text>
                                                    <Text style={[styles.fontLabelTr, isSelected && common.buttonTextPrimary]}>
                                                        {font.label}
                                                    </Text>
                                                </TouchableOpacity>
                                            );
                                        })}
                                    </View>
                                </ScrollView>
                                {Platform.OS !== 'web' && selectedFont.hasQuranMarks === false && (
                                    <Text style={[common.smallText, common.mtSm]}>{t('share.fontNoQuranMarks')}</Text>
                                )}
                            </View>

                            {/* Font Scale */}
                            <View style={styles.controlSection}>
                                <Text style={[common.textStrong, common.mbSm]}>
                                    {t('share.fontSize', { percent: Math.round(fontScale * 100) })}
                                </Text>
                                <View style={[common.rowGap, common.center]}>
                                    <TouchableOpacity
                                        style={[styles.controlButton, common.flex1]}
                                        disabled={isGenerating || fontScale <= 0.5}
                                        onPress={() => {
                                            const s = Math.max(0.5, Math.round((fontScale - 0.1) * 10) / 10);
                                            setFontScale(s);
                                            void regenerateImage(mode, selectedSize, selectedFontId, s);
                                        }}
                                    >
                                        <Text style={styles.scaleButtonTextSmall}>A−</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={[styles.controlButton, common.flex1]}
                                        disabled={isGenerating}
                                        onPress={() => {
                                            setFontScale(1.0);
                                            void regenerateImage(mode, selectedSize, selectedFontId, 1.0);
                                        }}
                                    >
                                        <Text style={common.actionButtonText}>{t('share.reset')}</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={[styles.controlButton, common.flex1]}
                                        disabled={isGenerating || fontScale >= 2.0}
                                        onPress={() => {
                                            const s = Math.min(2.0, Math.round((fontScale + 0.1) * 10) / 10);
                                            setFontScale(s);
                                            void regenerateImage(mode, selectedSize, selectedFontId, s);
                                        }}
                                    >
                                        <Text style={styles.scaleButtonTextLarge}>A+</Text>
                                    </TouchableOpacity>
                                </View>
                            </View>

                            {/* Background */}
                            <View style={styles.controlSection}>
                                <Text style={[common.textStrong, common.mbSm]}>{t('share.background')}</Text>
                                <ShareBackdropPicker
                                    selected={backdrop}
                                    onSelect={(id) => regenerateImage(mode, selectedSize, undefined, undefined, id)}
                                    width={selectedSize.width}
                                    height={selectedSize.height}
                                    mode={mode}
                                    disabled={isGenerating}
                                />
                            </View>

                            {/* Theme Selection: the paper or binding page; the other backgrounds are always dark */}
                            {backdrop === 'plain' && (
                                <View style={styles.controlSection}>
                                    <Text style={[common.textStrong, common.mbSm]}>
                                        {t('share.themeSelection')}
                                    </Text>
                                    <View style={[common.rowGap, common.center]}>
                                        <TouchableOpacity
                                            style={[
                                                styles.controlButton,
                                                mode === 'light' && common.buttonPrimary
                                            ]}
                                            onPress={() => regenerateImage('light', selectedSize)}
                                            disabled={isGenerating}
                                        >
                                            <View>
                                                <Sun size={16} color={mode === 'light' ? theme.headerText : theme.text} />
                                            </View>
                                            <Text style={[
                                                common.actionButtonText,
                                                mode === 'light' && common.buttonTextPrimary
                                            ]}>
                                                {t('themeToggle.light')}
                                            </Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            style={[
                                                styles.controlButton,
                                                mode === 'dark' && common.buttonPrimary
                                            ]}
                                            onPress={() => regenerateImage('dark', selectedSize)}
                                            disabled={isGenerating}
                                        >
                                            <View>
                                                <Moon size={16} color={mode === 'dark' ? theme.headerText : theme.text} />
                                            </View>
                                            <Text style={[
                                                common.actionButtonText,
                                                mode === 'dark' && common.buttonTextPrimary
                                            ]}>
                                                {t('themeToggle.dark')}
                                            </Text>
                                        </TouchableOpacity>
                                    </View>
                                </View>
                            )}

                            {/* Size Selection */}
                            <View style={styles.controlSection}>
                                <Text style={[common.textStrong, common.mbSm]}>
                                    {t('share.sizeSelection')}
                                </Text>
                                <ImageSizePicker selected={selectedSize} onSelect={(size) => regenerateImage(mode, size)} disabled={isGenerating} showDimensions />
                            </View>

                            {isGenerating && (
                                <View style={[styles.loadingContainer, common.row, common.center]}>
                                    <RefreshCw size={14} color={theme.textSecondary} />
                                    <Text style={styles.loadingText}>
                                        {t('share.generating')}
                                    </Text>
                                </View>
                            )}

                            {/* Image Actions */}
                            <View style={styles.controlSection}>
                                <Text style={[common.textStrong, common.mbSm]}>
                                    {t('share.imageActions')}
                                </Text>

                                <View style={common.actionButtonRow}>
                                    <TouchableOpacity
                                        style={common.actionButton}
                                        onPress={handleDownload}
                                    >
                                        <View>
                                            <Download size={16} color={theme.text} />
                                        </View>
                                        <Text style={common.actionButtonText}>{t('common.download')}</Text>
                                    </TouchableOpacity>

                                    {Platform.OS === 'web' && (
                                        <>
                                            <TouchableOpacity
                                                style={common.actionButton}
                                                onPress={handleCopy}
                                            >
                                                <View>
                                                    <Copy size={16} color={theme.text} />
                                                </View>
                                                <Text style={common.actionButtonText}>{t('common.copy')}</Text>
                                            </TouchableOpacity>

                                            <TouchableOpacity
                                                style={common.actionButton}
                                                onPress={handleOpenInNewTab}
                                            >
                                                <View>
                                                    <ExternalLink size={16} color={theme.text} />
                                                </View>
                                                <Text style={common.actionButtonText}>{t('share.openInNewTab')}</Text>
                                            </TouchableOpacity>
                                        </>
                                    )}
                                </View>
                            </View>

                            {/* Video with recitation (web only) - remounted per image so it never shares a stale video */}
                            <View style={styles.controlSection}>
                                <VerseVideoActions
                                    key={currentImage}
                                    verseData={verseData}
                                    size={selectedSize}
                                    getImageUrl={async () => currentImage}
                                    disabled={isGenerating}
                                />
                            </View>

                            {/* Share Platforms */}
                            <View style={styles.controlSection}>
                                <Text style={[common.textStrong, common.mbSm]}>
                                    {t('common.share')}
                                </Text>

                                <View style={common.gapSm}>
                                    {platforms.map((platform) => (
                                        <TouchableOpacity
                                            key={platform.id}
                                            style={styles.platformButton}
                                            onPress={() => handlePlatformShare(platform.id)}
                                            activeOpacity={0.7}
                                        >
                                            <View style={common.iconBox}>
                                                <PlatformIcon spec={platform.icon} size={20} color={theme.text} />
                                            </View>
                                            <Text style={common.text}>
                                                {platform.name}
                                            </Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>
                            </View>

                            {/* Verse Info */}
                            <View style={[styles.verseInfo, common.row, common.center]}>
                                <BookOpen size={14} color={theme.textSecondary} />
                                <Text style={styles.verseInfoText}>
                                    {getVerseLabel(verseData, settings.verseNumberStyle)}
                                </Text>
                            </View>

                        </ScrollView>
                    </View>
                </SafeAreaView>
            </View>

            {/* Hidden view for capturing on Native */}
            {Platform.OS !== 'web' && (
                <View style={common.offscreen}>
                    <ViewShot ref={viewShotRef} options={{ format: 'png', quality: 0.9 }}>
                        <NativeVerseImageDesign
                            verseData={verseData}
                            themeMode={mode}
                            size={selectedSize}
                            arabicFontFamily={getArabicFontFamily(selectedFont)}
                            fontScale={fontScale}
                            backdrop={backdrop}
                        />
                    </ViewShot>
                </View>
            )}
        </Modal>
    );
};

