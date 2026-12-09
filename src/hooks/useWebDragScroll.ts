import { RefObject, useEffect } from 'react';
import { Platform, ScrollView } from 'react-native';

/** Pointer travel past which a press counts as a drag, so the click that ends it does not select anything */
const DRAG_THRESHOLD = 6;

/**
 * On the web, lets a horizontal ScrollView be dragged with the mouse and scrolled with a plain (vertical) wheel,
 * as it can be swiped on a phone. A no-op on native.
 */
export const useWebDragScroll = (scroll: RefObject<ScrollView | null>) => {
    useEffect(() => {
        if (Platform.OS !== 'web') return;
        const node = (scroll.current as any)?.getScrollableNode?.() as HTMLElement | undefined;
        if (!node) return;

        let startX = 0;
        let startLeft = 0;
        let pressed = false;
        let dragged = false;

        const onDown = (e: PointerEvent) => {
            if (e.pointerType !== 'mouse' || e.button !== 0) return;
            pressed = true;
            dragged = false;
            startX = e.clientX;
            startLeft = node.scrollLeft;
        };
        const onMove = (e: PointerEvent) => {
            if (!pressed) return;
            const dx = e.clientX - startX;
            if (!dragged && Math.abs(dx) < DRAG_THRESHOLD) return;
            dragged = true;
            node.style.cursor = 'grabbing';
            node.style.userSelect = 'none';
            node.scrollLeft = startLeft - dx;
        };
        const onUp = () => {
            pressed = false;
            node.style.cursor = '';
            node.style.userSelect = '';
        };
        // A drag ends in a click on whatever is under the pointer: swallow it
        const onClick = (e: MouseEvent) => {
            if (!dragged) return;
            dragged = false;
            e.stopPropagation();
            e.preventDefault();
        };
        const onWheel = (e: WheelEvent) => {
            if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
            node.scrollLeft += e.deltaY;
            e.preventDefault();
        };

        node.addEventListener('pointerdown', onDown);
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        node.addEventListener('click', onClick, true);
        node.addEventListener('wheel', onWheel, { passive: false });
        return () => {
            node.removeEventListener('pointerdown', onDown);
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            node.removeEventListener('click', onClick, true);
            node.removeEventListener('wheel', onWheel);
        };
    }, [scroll]);
};
