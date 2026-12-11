import { Platform, Alert, Share as RNShare } from 'react-native';
// Expo FileSystem yerel dosya oluşturmak için
let FileSystem: any = null;
let Sharing: any = null;
try {
    FileSystem = require('expo-file-system');
    Sharing = require('expo-sharing');
} catch (e: any) {
    // Web veya modül yoksa sorun değil
}
import { Sun, Moon, Share2 } from 'lucide-react-native';
import { VerseShareData, ShareOptions, ImageGenerationOptions, IconSpec } from '@/types';
import i18n from '@/i18n';
import { VerseImageGenerator } from './verseImageGenerator';
import { getDefaultImageSize } from './imageSizes';
import { getVerseFileName, getVerseLabel } from './verseRange';

// Web globals
declare const window: any;
declare const navigator: any;
declare const document: any;

// Conditional import for native platforms only
let Share: any = null;
let Social: any = null;

if (Platform.OS !== 'web') {
    try {
        const RNShareModule = require('react-native-share');
        Share = RNShareModule.default || RNShareModule;
        Social = RNShareModule.Social;
    } catch (error) {
        // react-native-share yoksa sessiz geç
    }
}

export class ShareService {
    private static readonly APP_URL = 'https://kuran360.com';
    private static lastVerseData: VerseShareData | null = null;

    /**
     * Ayet URL'ini oluşturur
     */
    static generateVerseUrl(surahNumber: number, verseNumber: number): string {
        return `${this.APP_URL}/surah/${surahNumber}/verse/${verseNumber}`;
    }

    /**
     * Ana ayetin paylaşım metnini oluşturur
     */
    static generateShareText(verseData: VerseShareData): string {
        ShareService.lastVerseData = verseData;
        const { arabicText, translation, verseNumber, surahNumber } = verseData;
        // RTL gömme işaretleri ile Arapça satırın sağa dayalı görünmesini destekle
        const RLE = '\u202B'; // Right-to-Left Embedding
        const PDF = '\u202C'; // Pop directional formatting
        const rtlArabic = `${RLE}${arabicText}${PDF}`;
        const url = this.generateVerseUrl(surahNumber, verseNumber);
        // Yeni sade format
        // Arapça
        // (boş satır)
        // Çeviri
        // (boş satır)
        // URL (sure/ayet bilgisi istemiyorsan kaldırılabilir)
        return [
            rtlArabic,
            '',
            `${translation}`,
            '',
            `${url}`
        ].join('\n');
    }

    /**
     * Tüm platformlar için aynı paylaşım metni oluşturur
     */
    static generatePlatformSpecificText(verseData: VerseShareData, platform: ShareOptions['platform']): string {
        return this.buildShareTemplate(verseData, platform);
    }

    /**
     * Tek merkezli şablon üretimi.
     * Format: Arapça (RTL embed) + boş satır + çeviri (gerekirse kısaltılır) + boş satır + URL
     * Twitter için çeviri kısmını güvenli bir uzunluğa kısaltır.
     */
    private static buildShareTemplate(verseData: VerseShareData, platform?: string): string {
        // Her şablon üretiminde cache güncelle (fallback için)
        ShareService.lastVerseData = verseData;
        const { arabicText, translation, surahNumber, verseNumber } = verseData;
        const url = this.generateVerseUrl(surahNumber, verseNumber);
        const RLE = '\u202B';
        const PDF = '\u202C';
        // Twitter bazı yönlendirme (RLE/PDF) karakterleri + çok satırlı ilk kısmı kestirebiliyor; twitter için sade bırak.
        const rtlArabic = platform === 'twitter' ? arabicText : `${RLE}${arabicText}${PDF}`;
        let tr = translation?.trim() || '';
        if (platform === 'twitter') {
            const MAX = 240; // 280 sınırına tampon
            if (tr.length > MAX) tr = tr.slice(0, MAX - 1).trimEnd() + '…';
        }
        const template = [rtlArabic, tr, url].join('\n\n');
        return template;
    }

    /**
     * Sadece resim oluşturur, paylaşmaz (platform-specific paylaşım için)
     */
    static async generateVerseImageForSharing(verseData: VerseShareData, options?: ImageGenerationOptions): Promise<string | null> {
        try {
            ShareService.lastVerseData = verseData;
            const imageOptions: ImageGenerationOptions = {
                themeMode: options?.themeMode || 'light',
                size: options?.size || getDefaultImageSize(),
                arabicFontCss: options?.arabicFontCss,
                fontScale: options?.fontScale,
                backdrop: options?.backdrop,
            };
            const imageUrl = await VerseImageGenerator.generateVerseImage(verseData, imageOptions);
            if (!imageUrl) {
                return null;
            }
            return imageUrl;
        } catch (error) {
            console.error('Resim oluşturma hatası:', error);
            return null;
        }
    }

    /**
     * Ayet resmini oluşturup paylaşır (sadece 'image_*' platformları seçildiğinde kullanılmalı)
     */
    static async shareVerseWithImage(verseData: VerseShareData, options?: ShareOptions & ImageGenerationOptions): Promise<void> {
        try {
            ShareService.lastVerseData = verseData;
            // Resmi oluştur
            const imageOptions: ImageGenerationOptions = {
                themeMode: options?.themeMode || 'light',
                size: options?.size || getDefaultImageSize(),
                arabicFontCss: options?.arabicFontCss,
                fontScale: options?.fontScale,
                backdrop: options?.backdrop,
            };
            const imageUrl = await VerseImageGenerator.generateVerseImage(verseData, imageOptions);

            if (!imageUrl) {
                Alert.alert(i18n.t('common.error'), i18n.t('share.imageCreateFailedRetry'));
                return;
            }

            // Tam şablon metni
            const verseUrl = this.generateVerseUrl(verseData.surahNumber, verseData.verseNumber);
            const messageTemplate = this.generateShareText(verseData);

            if (Platform.OS === 'web') {
                await this.shareImageOnWeb(imageUrl, messageTemplate, '', verseUrl, verseData);
            } else if (Sharing && await Sharing.isAvailableAsync()) {
                const localFile = await this.ensureLocalFile(imageUrl, 'verse_share.png');
                await Sharing.shareAsync(localFile, {
                    mimeType: 'image/png',
                    dialogTitle: messageTemplate,
                    UTI: 'public.png'
                });
            } else if (Share) {
                const localFile = await this.ensureLocalFile(imageUrl, 'verse_share.png');
                const shareOptions = {
                    url: localFile,
                    message: messageTemplate,
                    type: 'image/png',
                };
                await Share.open(shareOptions);
            } else {
                Alert.alert(i18n.t('common.error'), i18n.t('share.notSupported'));
            }
        } catch (error: any) {
            if (error?.message !== 'User did not share') {
                console.error('Resimli paylaşım hatası:', error);
                Alert.alert(i18n.t('common.error'), i18n.t('share.failed'));
            }
        }
    }

    /**
     * Base64 data URL ise yerel dosyaya çevirir; değilse olduğu gibi döner
     */
    private static async ensureLocalFile(imageUrl: string, filename: string): Promise<string> {
        try {
            if (Platform.OS === 'web') return imageUrl; // Web'de dosya yolu gerekmiyor
            if (!FileSystem) return imageUrl;
            if (!imageUrl.startsWith('data:image')) return imageUrl; // Zaten dosya ya da uzak URL

            const base64Part = imageUrl.split(',')[1];
            if (!base64Part) return imageUrl;

            const fileUri = FileSystem.cacheDirectory + filename;
            await FileSystem.writeAsStringAsync(fileUri, base64Part, { encoding: FileSystem.EncodingType.Base64 });
            return fileUri;
        } catch (error) {
            console.log('ensureLocalFile hata:', error);
            return imageUrl;
        }
    }

    /**
     * Web'de resim ve link paylaşımı - Sadece resim ve link
     */
    static async shareImageOnWeb(imageUrl: string, message: string, _title: string, url: string, verseData?: VerseShareData): Promise<void> {
        try {
            // Web Share API ile resim ve link paylaşımı
            if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare) {
                const response = await fetch(imageUrl);
                const blob = await response.blob();
                const file = new File([blob], 'verse.png', { type: 'image/png' });

                if (navigator.canShare({ files: [file] })) {
                    await navigator.share({
                        files: [file],
                        title: 'Kuran360',
                        text: message,
                        url: url
                    });
                    return;
                }
            }

            // Web Share API desteklenmiyorsa platform seçimi sun
            this.showPlatformOptions(imageUrl, url, verseData);

        } catch (error: any) {
            if (error?.name === 'AbortError') return; // user dismissed the share sheet
            console.error('Web resim paylaşım hatası:', error);
            this.showPlatformOptions(imageUrl, url, verseData);
        }
    }

    /**
     * Platform seçeneklerini göster
     */
    static showPlatformOptions(imageUrl: string, url: string, verseData?: VerseShareData): void {
        Alert.alert(
            i18n.t('share.choosePlatform'),
            i18n.t('share.choosePlatformMessage'),
            [
                {
                    text: 'Twitter',
                    onPress: () => this.shareToSocialPlatform('twitter', imageUrl, url, verseData)
                },
                {
                    text: 'Facebook',
                    onPress: () => this.shareToSocialPlatform('facebook', imageUrl, url, verseData)
                },
                {
                    text: 'WhatsApp',
                    onPress: () => this.shareToSocialPlatform('whatsapp', imageUrl, url, verseData)
                },
                {
                    text: 'Instagram',
                    onPress: () => this.shareToSocialPlatform('instagram', imageUrl, url)
                },
                {
                    text: i18n.t('common.download'),
                    onPress: () => this.downloadImageAsBlob(imageUrl, verseData)
                },
                {
                    text: i18n.t('common.cancel'),
                    style: 'cancel'
                }
            ]
        );
    }

    /**
     * Belirli sosyal medya platformuna paylaş
     */
    static shareToSocialPlatform(platform: string, imageUrl: string, url: string, verseData?: VerseShareData): void {
        console.log(`${platform} platformu için paylaşım başlatılıyor:`, { imageUrl, url });

        try {
            switch (platform) {
                case 'twitter':
                    this.shareToTwitterWithImage(imageUrl, url, verseData);
                    break;
                case 'facebook':
                    this.shareToFacebookWithImage(imageUrl, url, verseData);
                    break;
                case 'whatsapp':
                    this.shareToWhatsAppWithImage(imageUrl, url, verseData);
                    break;
                case 'telegram':
                    this.shareToTelegramWithImage(imageUrl, url, verseData);
                    break;
                case 'instagram':
                    // Instagram web'de direct link paylaşımı desteklemiyor
                    Alert.alert(
                        'Instagram',
                        i18n.t('share.instagramHint'),
                        [
                            { text: i18n.t('common.download'), onPress: () => this.downloadImageAsBlob(imageUrl) },
                            { text: i18n.t('common.cancel'), style: 'cancel' }
                        ]
                    );
                    return;
                default:
                    console.log('Bilinmeyen platform:', platform);
                    return;
            }
        } catch (error) {
            console.error(`${platform} paylaşım hatası:`, error);
            Alert.alert(i18n.t('common.error'), i18n.t('share.failed'));
        }
    }

    /**
     * Twitter'a resim ile birlikte paylaş
     */
    static async shareToTwitterWithImage(imageUrl: string, url: string, verseData?: VerseShareData): Promise<void> {
        try {
            const sourceData = verseData || ShareService.lastVerseData;
            const messageTemplate = sourceData ? this.buildShareTemplate(sourceData, 'twitter') : url;

            if (Platform.OS === 'web') {
                // Web'de Twitter'a resim paylaşımı için özel yaklaşım
                let shared = false;
                if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare) {
                    // Web Share API ile resim paylaşımı dene
                    const response = await fetch(imageUrl);
                    const blob = await response.blob();
                    const file = new File([blob], 'verse.png', { type: 'image/png' });

                    if (navigator.canShare({ files: [file] })) {
                        await navigator.share({
                            files: [file],
                            title: 'Kuran360',
                            text: messageTemplate
                        });
                        shared = true;
                    }
                }
                if (!shared) {
                    // Fallback: Twitter intent URL'i
                    const text = encodeURIComponent(messageTemplate);
                    const twitterUrl = `https://twitter.com/intent/tweet?text=${text}`;
                    this.openUrlInNewTab(twitterUrl);
                }
            } else {
                // Native platformlar için: data URL ise dosyaya çevir
                const localFile = await this.ensureLocalFile(imageUrl, `twitter_verse_${Date.now()}.png`);
                if (Share && Social) {
                    await Share.shareSingle({
                        social: Social.Twitter,
                        message: messageTemplate,
                        url: localFile,
                    });
                } else {
                    await RNShare.share({
                        message: messageTemplate,
                        url: localFile,
                    });
                }
            }
        } catch (error: any) {
            if (error?.name === 'AbortError') return; // user dismissed the share sheet
            console.error('Twitter paylaşım hatası:', error);
            Alert.alert(i18n.t('common.error'), i18n.t('share.platformFailed', { platform: 'Twitter' }));
        }
    }

    /**
     * Facebook'a resim ile birlikte paylaş
     */
    static async shareToFacebookWithImage(imageUrl: string, url: string, verseData?: VerseShareData): Promise<void> {
        try {
            const sourceData = verseData || ShareService.lastVerseData;
            const messageTemplate = sourceData ? this.buildShareTemplate(sourceData, 'facebook') : url;

            if (Platform.OS === 'web') {
                const encodedUrl = encodeURIComponent(url);
                const encodedQuote = encodeURIComponent(messageTemplate);
                const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedQuote}`;
                this.openUrlInNewTab(facebookUrl);
            } else {
                const localFile = await this.ensureLocalFile(imageUrl, `facebook_verse_${Date.now()}.png`);
                if (Share && Social) {
                    await Share.shareSingle({
                        social: Social.Facebook,
                        message: messageTemplate,
                        url: localFile,
                    });
                } else {
                    await RNShare.share({
                        message: messageTemplate,
                        url: localFile,
                    });
                }
            }
        } catch (error) {
            console.error('Facebook paylaşım hatası:', error);
            Alert.alert(i18n.t('common.error'), i18n.t('share.platformFailed', { platform: 'Facebook' }));
        }
    }

    /**
     * WhatsApp'a resim ile birlikte paylaş
     */
    static async shareToWhatsAppWithImage(imageUrl: string, url: string, verseData?: VerseShareData): Promise<void> {
        try {
            const sourceData = verseData || ShareService.lastVerseData;
            const messageTemplate = sourceData ? this.buildShareTemplate(sourceData, 'whatsapp') : url;

            if (Platform.OS === 'web') {
                const message = encodeURIComponent(messageTemplate);
                const whatsappUrl = `https://api.whatsapp.com/send?text=${message}`;
                this.openUrlInNewTab(whatsappUrl);
            } else {
                const localFile = await this.ensureLocalFile(imageUrl, `whatsapp_verse_${Date.now()}.png`);
                if (Share && Social) {
                    await Share.shareSingle({
                        social: Social.Whatsapp,
                        message: messageTemplate,
                        url: localFile,
                    });
                } else {
                    await RNShare.share({
                        message: messageTemplate,
                        url: localFile,
                    });
                }
            }
        } catch (error) {
            console.error('WhatsApp paylaşım hatası:', error);
            Alert.alert(i18n.t('common.error'), i18n.t('share.platformFailed', { platform: 'WhatsApp' }));
        }
    }

    /**
     * Telegram'a resim ile birlikte paylaş
     */
    static async shareToTelegramWithImage(imageUrl: string, url: string, verseData?: VerseShareData): Promise<void> {
        try {
            const sourceData = verseData || ShareService.lastVerseData;
            const messageTemplate = sourceData ? this.buildShareTemplate(sourceData, 'telegram') : url;

            if (Platform.OS === 'web') {
                const telegramUrl = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(messageTemplate)}`;
                this.openUrlInNewTab(telegramUrl);
            } else {
                const localFile = await this.ensureLocalFile(imageUrl, `telegram_verse_${Date.now()}.png`);
                if (Share && Social) {
                    await Share.shareSingle({
                        social: Social.Telegram,
                        message: messageTemplate,
                        url: localFile,
                    });
                } else {
                    await RNShare.share({
                        message: messageTemplate,
                        url: localFile,
                    });
                }
            }
        } catch (error) {
            console.error('Telegram paylaşım hatası:', error);
            Alert.alert(i18n.t('common.error'), i18n.t('share.platformFailed', { platform: 'Telegram' }));
        }
    }

    /**
     * Web'de resmi indir
     */
    static downloadImageAsBlob(imageUrl: string, verseData?: VerseShareData): void {
        try {
            const link = document.createElement('a');
            const filename = verseData
                ? getVerseFileName(verseData, 'png')
                : `verse_${Date.now()}.png`;

            link.href = imageUrl;
            link.download = filename;
            link.style.display = 'none';

            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);

            // The caller owns imageUrl and may keep using it (preview, copy, share), so do not revoke it here.

            Alert.alert(i18n.t('common.success'), i18n.t('share.downloadedAs', { filename }));

        } catch (error) {
            console.error('Resim indirme hatası:', error);
            Alert.alert(i18n.t('common.error'), 'Resim indirilemedi.');
        }
    }

    /**
     * Genel paylaşım fonksiyonu
     */
    static async shareVerse(verseData: VerseShareData, options?: ShareOptions): Promise<void> {
        try {
            const title = options?.title || getVerseLabel(verseData);
            const message = options?.message || this.generateShareText(verseData);
            const url = options?.url || this.generateVerseUrl(verseData.surahNumber, verseData.verseNumber);

            if (Platform.OS === 'web') {
                // Web için Web Share API kullan, yoksa fallback
                await this.shareOnWeb(message, title, url);
            } else if (Share) {
                // Native platformlar için react-native-share
                const shareOptions = {
                    title,
                    message: Platform.OS === 'ios' ? message : `${message}\n\n${url}`,
                    url: Platform.OS === 'ios' ? url : undefined,
                };
                const result = await Share.open(shareOptions);
                console.log('Paylaşım başarılı:', result);
            } else {
                // React Native'in built-in Share API'si
                await RNShare.share({
                    message: `${message}\n\n${url}`,
                    title,
                });
            }
        } catch (error: any) {
            if (error?.message !== 'User did not share') {
                console.error('Paylaşım hatası:', error);
                Alert.alert(i18n.t('common.error'), i18n.t('share.failed'));
            }
        }
    }

    /**
     * Web için paylaşım fonksiyonu
     */
    static async shareOnWeb(message: string, title: string, url: string): Promise<void> {
        try {
            // Web Share API dene
            if (typeof navigator !== 'undefined' && navigator.share) {
                await navigator.share({
                    title,
                    text: message,
                    url,
                });
                return;
            }

            // Clipboard fallback
            if (typeof navigator !== 'undefined' && navigator.clipboard) {
                await navigator.clipboard.writeText(`${message}\n\n${url}`);
                Alert.alert(i18n.t('common.copied'), i18n.t('share.verseTextCopied'));
                return;
            }

            // En son fallback
            Alert.alert(i18n.t('share.shareText'), `${message}\n\n${url}`);
        } catch (error) {
            console.log('Web paylaşım hatası:', error);
            Alert.alert(i18n.t('share.shareText'), `${message}\n\n${url}`);
        }
    }

    /**
     * Web'de belirli platforma yönlendirme
     */
    static shareOnWebPlatform(platform: string, message: string, url: string): void {
        const encodedMessage = encodeURIComponent(message);
        const encodedUrl = encodeURIComponent(url);

        let shareUrl: string;

        switch (platform) {
            case 'whatsapp':
                shareUrl = `https://api.whatsapp.com/send?text=${encodedMessage}%0A%0A${encodedUrl}`;
                console.log('WhatsApp Paylaşım URL\'si:', shareUrl);
                this.openUrlInNewTab(shareUrl);
                break;

            case 'twitter':
                shareUrl = `https://twitter.com/intent/tweet?text=${encodedMessage}`; // URL metnin içinde
                this.openUrlInNewTab(shareUrl);
                break;

            case 'facebook':
                shareUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedMessage}`;
                console.log('Facebook Paylaşım URL\'si:', shareUrl);
                this.openUrlInNewTab(shareUrl);
                break;

            case 'telegram':
                shareUrl = `https://t.me/share/url?url=${encodedUrl}&text=${encodedMessage}`;
                console.log('Telegram Paylaşım URL\'si:', shareUrl);
                this.openUrlInNewTab(shareUrl);
                break;

            default:
                // Genel paylaşım için fallback
                Alert.alert(i18n.t('share.shareText'), `${message}\n\n${url}`);
                break;
        }
    }

    /**
     * Web'de URL açma yardımcı fonksiyonu
     */
    static openUrlInNewTab(url: string): void {
        try {
            if (typeof window !== 'undefined' && window.open) {
                window.open(url, '_blank');
            } else {
                // React Native Web'de window.open çalışmazsa
                console.log('URL açılacak:', url);
                Alert.alert(
                    i18n.t('share.shareLink'),
                    i18n.t('share.openLinkToShare'),
                    [
                        { text: i18n.t('common.cancel'), style: 'cancel' },
                        {
                            text: i18n.t('common.copy'),
                            onPress: async () => {
                                try {
                                    if (typeof navigator !== 'undefined' && navigator.clipboard) {
                                        await navigator.clipboard.writeText(url);
                                        Alert.alert(i18n.t('common.success'), i18n.t('share.linkCopied'));
                                    }
                                } catch (e) {
                                    console.log('Clipboard hatası:', e);
                                }
                            }
                        }
                    ]
                );
            }
        } catch (error) {
            console.error('URL açma hatası:', error);
            Alert.alert(i18n.t('share.shareLink'), url);
        }
    }

    /**
     * Web için fallback paylaşım (clipboard)
     */
    static fallbackWebShare(message: string, url: string): void {
        const textToCopy = `${message}\n\n${url}`;
        Alert.alert(i18n.t('share.shareText'), textToCopy);
    }

    /**
     * Manuel kopyalama fallback'i
     */
    static manualCopyFallback(text: string): void {
        Alert.alert(i18n.t('share.shareText'), text);
    }

    /**
     * Belirli bir platforma paylaşım
     */
    static async shareToSpecificPlatform(
        verseData: VerseShareData,
        platform: 'twitter' | 'whatsapp' | 'facebook' | 'telegram'
    ): Promise<void> {
        try {
            const message = this.generatePlatformSpecificText(verseData, platform);
            // Tek şablon kullanımına geçiş: (generatePlatformSpecificText içten buildShareTemplate çağırıyor)
            const url = this.generateVerseUrl(verseData.surahNumber, verseData.verseNumber);

            if (Platform.OS === 'web') {
                // Web'de platform-specific URL'ler oluştur
                this.shareOnWebPlatform(platform, message, url);
            } else if (Share && Social) {
                // Native platformlar için react-native-share
                switch (platform) {
                    case 'twitter':
                        await Share.shareSingle({
                            social: Social.Twitter,
                            message: message,
                        });
                        break;

                    case 'whatsapp':
                        await Share.shareSingle({
                            social: Social.Whatsapp,
                            message: Platform.OS === 'ios' ? message : `${message}\n\n${url}`,
                        });
                        break;

                    case 'facebook':
                        await Share.shareSingle({
                            social: Social.Facebook,
                            message: message,
                            url: url,
                        });
                        break;

                    case 'telegram':
                        await Share.shareSingle({
                            social: Social.Telegram,
                            message: Platform.OS === 'ios' ? message : `${message}\n\n${url}`,
                        });
                        break;
                }
            } else {
                // Fallback: genel paylaşım
                await this.shareVerse(verseData);
            }
        } catch (error: any) {
            if (error?.message !== 'User did not share') {
                console.error(`${platform} paylaşım hatası:`, error);

                // Uygulama yüklü değilse genel paylaşıma yönlendir
                if (error?.message?.includes('not installed') || error?.message?.includes('not available')) {
                    Alert.alert(
                        i18n.t('share.appNotFound'),
                        i18n.t('share.appNotFoundMessage', { platform: this.getPlatformName(platform) }),
                        [
                            { text: i18n.t('common.no'), style: 'cancel' },
                            {
                                text: i18n.t('common.yes'),
                                onPress: () => this.shareVerse(verseData)
                            }
                        ]
                    );
                } else {
                    Alert.alert(i18n.t('common.error'), i18n.t('share.failed'));
                }
            }
        }
    }

    /**
     * Platforma özel isim döndürür
     */
    private static getPlatformName(platform: string): string {
        const names: Record<string, string> = {
            'twitter': 'Twitter/X',
            'whatsapp': 'WhatsApp',
            'facebook': 'Facebook',
            'telegram': 'Telegram',
        };
        return names[platform] || platform;
    }

    /**
     * Platform ikonları
     */
    static getPlatformIcon(platform: string): string {
        const icons: Record<string, string> = {
            'twitter': '🐦',
            'whatsapp': '💬',
            'facebook': '📘',
            'telegram': '✈️',
            'instagram': '📷',
            'generic': '📤',
        };
        return icons[platform] || '📤';
    }

    /**
     * Kullanılabilir platformların listesi
     */
    static getAvailablePlatforms(): Array<{ id: string; name: string; icon: IconSpec }> {
        return [
            { id: 'image_light', name: 'Resim (Light)', icon: { kind: 'lucide', Icon: Sun } },
            { id: 'image_dark', name: 'Resim (Dark)', icon: { kind: 'lucide', Icon: Moon } },
            { id: 'twitter', name: 'Twitter/X', icon: { kind: 'brand', name: 'x-twitter' } },
            { id: 'whatsapp', name: 'WhatsApp', icon: { kind: 'brand', name: 'whatsapp' } },
            { id: 'telegram', name: 'Telegram', icon: { kind: 'brand', name: 'telegram' } },
            { id: 'facebook', name: 'Facebook', icon: { kind: 'brand', name: 'facebook' } },
            { id: 'generic', name: 'Metin (Genel)', icon: { kind: 'lucide', Icon: Share2 } },
        ];
    }
}
