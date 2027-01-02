import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import type { Track } from '@/utils/sunScene';
import type { SunClock } from './sunClock';

export interface DrivenProps {
    clock: SunClock;
    /** Applied in this order: move, turn, scale */
    x?: Track;
    y?: Track;
    /** Degrees */
    rotate?: Track;
    scale?: Track;
    scaleX?: Track;
    opacity?: Track;
    /** Shown only in the close view of a prayer time, or only in the view of the day */
    only?: 'focus' | 'day';
    /** What is inside can be reached by a screen reader or the keyboard */
    reachable?: boolean;
    style?: StyleProp<ViewStyle>;
    children?: ReactNode;
}
