import type { RefObject } from 'react';
import { Platform, Share, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';

/**
 * A captured card goes out as a picture: the share sheet on phones, Web Share or a download in the browser.
 * `text` goes with it where the platform can send both (not Android: React Native's Share drops the file there,
 * and expo-sharing takes no text).
 */
export const shareImage = async (uri: string, fileName: string, text?: string) => {
    if (Platform.OS === 'ios' && text) {
        await Share.share({ url: uri, message: text });
        return;
    }
    if (Platform.OS !== 'web') {
        if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png' });
        return;
    }
    const blob = await (await fetch(uri)).blob();
    const file = new File([blob], fileName, { type: 'image/png' });
    const nav = globalThis.navigator as Navigator | undefined;
    if (nav?.canShare?.({ files: [file] })) {
        await nav.share({ files: [file], ...(text && { text }) });
        return;
    }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(link.href);
};

/**
 * Draws a card at the shared picture's own size (e.g. 1080 wide), whatever size it has on screen, and shares it.
 * A cancelled share sheet throws an AbortError, which callers ignore.
 */
export const captureAndShareCard = async (
    card: RefObject<View | null>,
    cardWidth: number,
    output: { width: number; height: number },
    fileName: string,
) => {
    if (!card.current) return;
    // react-native-web has no findNodeHandle, so the browser draws the card's own DOM node
    const uri = Platform.OS === 'web'
        ? (await (await import('html2canvas')).default(card.current as unknown as HTMLElement, { backgroundColor: null, scale: output.width / cardWidth })).toDataURL('image/png')
        : await captureRef(card, { format: 'png', quality: 1, result: 'tmpfile', width: output.width, height: output.height });
    await shareImage(uri, fileName);
};
