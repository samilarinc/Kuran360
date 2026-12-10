import React, { useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { buildBackdrop, markShapes, MARK_ASPECT, shapesToSvg, ShareBackdropId } from '@/utils/shareBackdrops';

interface ShareBackdropProps {
    id: ShareBackdropId;
    /** The picture's own size: stars, skyline and lattice are laid out for it */
    width: number;
    height: number;
    /** Size it is shown at (a preview or thumbnail); the drawing scales to it. Defaults to width × height */
    displayWidth?: number;
    displayHeight?: number;
    /** Paper or binding for the plain background */
    mode?: 'light' | 'dark';
}

// Gradient ids must not clash between drawings on the same web page
let nextId = 0;
const useDrawingId = () => {
    const id = useRef('');
    if (!id.current) id.current = `bd${++nextId}`;
    return id.current;
};

/** A share picture's background (night sky, dawn, star lattice or the plain page) filling its parent */
export const ShareBackdrop: React.FC<ShareBackdropProps> = ({ id, width, height, displayWidth, displayHeight, mode = 'light' }) => {
    const drawingId = useDrawingId();
    const xml = useMemo(() => {
        const backdrop = buildBackdrop(id, Math.round(width), Math.round(height), mode);
        return shapesToSvg(backdrop.width, backdrop.height, backdrop.shapes, drawingId);
    }, [id, width, height, mode, drawingId]);
    return (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <SvgXml xml={xml} width={displayWidth ?? width} height={displayHeight ?? height} />
        </View>
    );
};

interface ShareMarkProps {
    size: number;
    color: string;
}

/** The app's mark (the open mushaf under rays, as in the app icon), for the corner of a share picture */
export const ShareMark: React.FC<ShareMarkProps> = ({ size, color }) => {
    const xml = useMemo(() => shapesToSvg(626, 590, markShapes(color, 0, 0, 626)), [color]);
    return <SvgXml xml={xml} width={size} height={size * MARK_ASPECT} />;
};
