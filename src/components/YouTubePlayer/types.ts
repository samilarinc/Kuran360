import type { StyleProp, ViewStyle } from 'react-native';

export interface YouTubePlayerProps {
    videoId: string;
    /** Seconds to start from */
    start?: number;
    /** Called about every second while playing, with the current time in seconds */
    onTime?: (seconds: number) => void;
    onEnded?: () => void;
    /** The player refused the video: 101/150 when its owner turned embedding off, 100 when it is gone */
    onError?: (code: number) => void;
    style?: StyleProp<ViewStyle>;
}

export interface YouTubePlayerHandle {
    seekTo: (seconds: number) => void;
}
