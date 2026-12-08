import type { StyleProp, ViewStyle } from 'react-native';

export interface YouTubePlayerProps {
    videoId: string;
    /** Seconds to start from */
    start?: number;
    /** Called about every second while playing, with the current time in seconds */
    onTime?: (seconds: number) => void;
    onEnded?: () => void;
    style?: StyleProp<ViewStyle>;
}

export interface YouTubePlayerHandle {
    seekTo: (seconds: number) => void;
}
