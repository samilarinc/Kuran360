import React, { useLayoutEffect, useRef } from 'react';
import { View } from 'react-native';
import { trackAt } from '@/utils/sunScene';
import type { DrivenProps } from './Driven.types';

/**
 * The browser's side of Driven.tsx: react-native-web would render every animated view anew on each frame, so the two
 * styles that move are written to the element, and only when they have changed.
 */
export const Driven: React.FC<DrivenProps> = ({ clock, x, y, rotate, scale, scaleX, opacity, only, reachable, style, children }) => {
    const ref = useRef<View>(null);
    const written = useRef({ transform: '', opacity: '' });

    useLayoutEffect(() => {
        const element = ref.current as unknown as HTMLElement | null;
        if (!element) return;
        const write = (name: 'transform' | 'opacity', value: string) => {
            if (written.current[name] === value) return;
            written.current[name] = value;
            element.style[name] = value;
        };
        const paint = () => {
            const { minute, zoom } = clock.get();
            if (opacity || only) {
                const shown = (opacity ? trackAt(opacity, minute, zoom) : 1) * (only === 'focus' ? zoom : only === 'day' ? 1 - zoom : 1);
                write('opacity', shown.toFixed(3));
                // Nothing to move while it can't be seen
                if (shown < 0.001) return;
            }
            let transform = '';
            if (x || y) transform += `translate(${x ? trackAt(x, minute, zoom).toFixed(2) : 0}px,${y ? trackAt(y, minute, zoom).toFixed(2) : 0}px)`;
            if (rotate) transform += ` rotate(${trackAt(rotate, minute, zoom).toFixed(2)}deg)`;
            if (scale) transform += ` scale(${trackAt(scale, minute, zoom).toFixed(4)})`;
            if (scaleX) transform += ` scaleX(${trackAt(scaleX, minute, zoom).toFixed(4)})`;
            if (transform) write('transform', transform);
        };
        paint();
        return clock.subscribe(paint);
    }, [clock, x, y, rotate, scale, scaleX, opacity, only]);

    return <View ref={ref} pointerEvents={reachable ? 'box-none' : 'none'} style={style}>{children}</View>;
};
