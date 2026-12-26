import { NativeModule, requireOptionalNativeModule } from 'expo';

export type WalkKind = 'tawaf' | 'say';

export interface WalkRecording {
    active: boolean;
    kind: WalkKind | null;
    /** Date.now() at the start. */
    startedAt: number;
    marks: number;
    /** Paths of the finished recordings, newest first. */
    files: string[];
}

declare class WalkRecorderModule extends NativeModule<{ onChanged: (state: WalkRecording) => void }> {
    /** Records raw sensors and locations to a file until `stop`, also with the screen off or the app closed. */
    start(kind: WalkKind, title: string, markLabel: string): Promise<void>;
    stop(): Promise<void>;
    /** Notes the moment a lap ended, to compare the counter with. */
    mark(): void;
    state(): WalkRecording;
}

/** Android only; null elsewhere. */
export const WalkRecorderNative = requireOptionalNativeModule<WalkRecorderModule>('WalkRecorder');
