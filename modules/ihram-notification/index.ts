import { NativeModule, requireOptionalNativeModule } from 'expo';

/** The texts, already translated: Android stores them to show the notification again without JS. */
export interface IhramNotificationContent {
    title: string;
    text: string;
    /** Shown when the notification is expanded (Android). */
    bigText: string;
    /** Android's notification channel. */
    channel: string;
    duasLabel: string;
    prohibitionsLabel: string;
}

declare class IhramNotificationModule extends NativeModule {
    /**
     * Android: the silent, ongoing notification, which comes back when it is swiped away and after a reboot, until
     * `hide`. iOS: a notification without a sound, and only while the app isn't open.
     */
    show(content: IhramNotificationContent): void;
    /** Takes it off the screen while laps are being counted; the next `show` brings it back. */
    pause(): void;
    hide(): void;
}

/** Android and iOS; null on the web and in app versions older than the module. */
export const IhramNotificationNative = requireOptionalNativeModule<IhramNotificationModule>('IhramNotification');
