import { Alert, Platform, Share } from 'react-native';
import { Sun, Moon, Share2 } from 'lucide-react-native';
import { VerseShareData, ImageGenerationOptions, IconSpec } from '@/types';
import i18n from '@/i18n';
import { VerseImageGenerator } from './verseImageGenerator';
import { getDefaultImageSize } from './imageSizes';
import { getVerseFileName, getVerseLabel } from './verseRange';
import { buildShareText, buildVerseText, buildXText, getVerseUrl } from './shareText';
import { shareImage } from './shareImage';

export type SharePlatform = 'twitter' | 'whatsapp' | 'facebook' | 'telegram';

const PLATFORM_NAMES: Record<SharePlatform, string> = {
    twitter: 'Twitter/X',
    whatsapp: 'WhatsApp',
    facebook: 'Facebook',
    telegram: 'Telegram',
};

/** The user closed the browser's share sheet */
const isCancelled = (error: unknown) => (error as Error | undefined)?.name === 'AbortError';

export class ShareService {
    /** The verse image, drawn on a canvas (web only; phones capture NativeVerseImageDesign instead) */
    static async generateVerseImageForSharing(verseData: VerseShareData, options?: ImageGenerationOptions): Promise<string | null> {
        return VerseImageGenerator.generateVerseImage(verseData, {
            ...options,
            themeMode: options?.themeMode || 'light',
            size: options?.size || getDefaultImageSize(),
        });
    }

    /** Sends the verse image: with its text to the platform's page on the web, through the share sheet on phones */
    static async shareToSocialPlatform(platform: SharePlatform, imageUrl: string, verseData: VerseShareData): Promise<void> {
        try {
            if (Platform.OS !== 'web') {
                await shareImage(imageUrl, getVerseFileName(verseData, 'png'), buildShareText(verseData));
                return;
            }
            // X's page takes no picture, so the browser's own share sheet goes first where it can send files
            if (platform === 'twitter' && await this.shareImageFileOnWeb(imageUrl, verseData)) return;
            this.openWebPlatform(platform, verseData);
        } catch (error) {
            console.error(`${platform} share error:`, error);
            Alert.alert(i18n.t('common.error'), i18n.t('share.platformFailed', { platform: PLATFORM_NAMES[platform] }));
        }
    }

    /** Sends the image to any app: the share sheet, or a download in browsers that can't share files */
    static async shareVerseImage(imageUrl: string, verseData: VerseShareData): Promise<void> {
        try {
            await shareImage(imageUrl, getVerseFileName(verseData, 'png'), buildShareText(verseData));
        } catch (error) {
            if (isCancelled(error)) return;
            console.error('Image share error:', error);
            Alert.alert(i18n.t('common.error'), i18n.t('share.failed'));
        }
    }

    /** Sends only the verse's text to a platform, for when its image could not be made */
    static async shareTextToPlatform(platform: SharePlatform, verseData: VerseShareData): Promise<void> {
        if (Platform.OS === 'web') this.openWebPlatform(platform, verseData);
        else await this.shareVerse(verseData);
    }

    /** Shares the verse as text */
    static async shareVerse(verseData: VerseShareData): Promise<void> {
        await this.shareText(getVerseLabel(verseData), buildShareText(verseData), i18n.t('share.verseTextCopied'));
    }

    /** Shares a text through the share sheet; browsers without one copy it and say so with `copiedNotice` */
    static async shareText(title: string, message: string, copiedNotice?: string): Promise<void> {
        try {
            if (Platform.OS !== 'web') {
                await Share.share({ message, title });
                return;
            }
            if (navigator.share) {
                await navigator.share({ title, text: message });
                return;
            }
            await navigator.clipboard.writeText(message);
            Alert.alert(i18n.t('common.copied'), copiedNotice);
        } catch (error) {
            if (isCancelled(error)) return;
            console.error('Text share error:', error);
            // The text itself, so it can still be copied by hand
            if (Platform.OS === 'web') Alert.alert(i18n.t('share.shareText'), message);
            else Alert.alert(i18n.t('common.error'), i18n.t('share.failed'));
        }
    }

    /** Web: downloads the image. The caller owns imageUrl and may keep using it, so it is not revoked here. */
    static downloadImageAsBlob(imageUrl: string, verseData: VerseShareData): void {
        try {
            const filename = getVerseFileName(verseData, 'png');
            const link = document.createElement('a');
            link.href = imageUrl;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            Alert.alert(i18n.t('common.success'), i18n.t('share.downloadedAs', { filename }));
        } catch (error) {
            console.error('Image download error:', error);
            Alert.alert(i18n.t('common.error'), i18n.t('share.downloadFailed'));
        }
    }

    static getAvailablePlatforms(): Array<{ id: string; name: string; icon: IconSpec }> {
        return [
            { id: 'image_light', name: i18n.t('share.imageLight'), icon: { kind: 'lucide', Icon: Sun } },
            { id: 'image_dark', name: i18n.t('share.imageDark'), icon: { kind: 'lucide', Icon: Moon } },
            { id: 'twitter', name: PLATFORM_NAMES.twitter, icon: { kind: 'brand', name: 'x-twitter' } },
            { id: 'whatsapp', name: PLATFORM_NAMES.whatsapp, icon: { kind: 'brand', name: 'whatsapp' } },
            { id: 'telegram', name: PLATFORM_NAMES.telegram, icon: { kind: 'brand', name: 'telegram' } },
            { id: 'facebook', name: PLATFORM_NAMES.facebook, icon: { kind: 'brand', name: 'facebook' } },
            { id: 'generic', name: i18n.t('share.textGeneric'), icon: { kind: 'lucide', Icon: Share2 } },
        ];
    }

    /** False when the browser can't send the file, so the caller falls back to the platform's page */
    private static async shareImageFileOnWeb(imageUrl: string, verseData: VerseShareData): Promise<boolean> {
        if (!navigator.share || !navigator.canShare) return false;
        try {
            const blob = await (await fetch(imageUrl)).blob();
            const file = new File([blob], getVerseFileName(verseData, 'png'), { type: 'image/png' });
            if (!navigator.canShare({ files: [file] })) return false;
            await navigator.share({ files: [file], text: buildXText(verseData) });
            return true;
        } catch (error) {
            if (isCancelled(error)) return true;
            console.error('Image file share error:', error);
            return false;
        }
    }

    private static openWebPlatform(platform: SharePlatform, verseData: VerseShareData): void {
        const encode = encodeURIComponent;
        // Facebook and Telegram take the link on its own, so their text goes without it
        const link = encode(getVerseUrl(verseData));
        const pages: Record<SharePlatform, () => string> = {
            twitter: () => `https://twitter.com/intent/tweet?text=${encode(buildXText(verseData))}`,
            whatsapp: () => `https://api.whatsapp.com/send?text=${encode(buildShareText(verseData))}`,
            facebook: () => `https://www.facebook.com/sharer/sharer.php?u=${link}&quote=${encode(buildVerseText(verseData))}`,
            telegram: () => `https://t.me/share/url?url=${link}&text=${encode(buildVerseText(verseData))}`,
        };
        window.open(pages[platform](), '_blank');
    }
}
