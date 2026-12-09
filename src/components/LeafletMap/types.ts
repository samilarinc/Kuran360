import { StyleProp, ViewStyle } from 'react-native';

export interface MapPoint {
    lat: number;
    lng: number;
}

export interface MapMarker extends MapPoint {
    id: string;
    label: string;
    /** Drawn larger in gilding, with its label always shown */
    selected?: boolean;
    /** Drawn faded, behind the others */
    dim?: boolean;
}

/** Points the map should bring into view together, no closer than maxZoom */
export interface MapFit {
    points: MapPoint[];
    maxZoom: number;
}

/** A wash over the tiles: aged paper, or darkened for the dark themes */
export type MapTint = 'antique' | 'night';

export interface LeafletMapProps {
    /** Where the map opens; later changes move it */
    center: MapPoint;
    zoom?: number;
    markers?: MapMarker[];
    /** The user's own position, drawn as a dot */
    user?: MapPoint | null;
    /** A fixed pin in the middle: the map moves under it and reports the point beneath */
    picking?: boolean;
    onPick?: (point: MapPoint) => void;
    onMarkerPress?: (id: string) => void;
    /** A dashed line through these points, e.g. a journey */
    path?: MapPoint[];
    /** Later changes fly the map to these points */
    fit?: MapFit;
    tint?: MapTint;
    style?: StyleProp<ViewStyle>;
}

/** A message from the page inside the frame */
export type MapEvent =
    | { type: 'ready' }
    | { type: 'move'; lat: number; lng: number }
    | { type: 'marker'; id: string };

/** A message to the page inside the frame */
export type MapCommand =
    | { type: 'markers'; markers: MapMarker[] }
    | { type: 'user'; point: MapPoint | null }
    | { type: 'center'; point: MapPoint; zoom?: number }
    | { type: 'path'; points: MapPoint[] }
    | { type: 'fit'; fit: MapFit };
