import { NativeModule, requireOptionalNativeModule } from 'expo';

export interface TawafLocation {
    /** Milliseconds of a clock that also runs while the phone sleeps and isn't changed by setting the time. */
    time: number;
    latitude: number;
    longitude: number;
    /** Meters. */
    accuracy: number;
}

export interface TawafMotion {
    time: number;
    /** Degrees the phone turned counterclockwise (seen from above) around the vertical over `seconds`. */
    turn: number;
    steps: number;
    seconds: number;
}

/** How a lap is announced: a finished lap, one that needs checking, or the end of the tawaf. */
export type TawafAlert = 'lap' | 'uncertain' | 'finished';

declare class TawafTrackerModule extends NativeModule<{
    onLocation: (event: TawafLocation) => void;
    onMotion: (event: TawafMotion) => void;
    /** Counting ended without `stop`: the app was swiped away, the service couldn't run or its time was up. */
    onStopped: () => void;
}> {
    /**
     * Starts location and motion updates, which go on with the screen off. Needs the location permission and the app
     * in the foreground. The texts are for Android's ongoing notification.
     */
    start(title: string, text: string): Promise<void>;
    stop(): Promise<void>;
    /** false when only the approximate location is allowed. */
    isPrecise(): boolean;
    /** Vibrates; Android updates the ongoing notification, iOS shows a notification while the app isn't open. */
    announce(title: string, text: string, alert: TawafAlert): void;
}

/** Android and iOS; null on the web and in app versions older than the module. */
export const TawafNative = requireOptionalNativeModule<TawafTrackerModule>('TawafTracker');
