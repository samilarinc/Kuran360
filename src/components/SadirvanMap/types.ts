import { StyleProp, ViewStyle } from 'react-native';

export interface MapPoint {
    lat: number;
    lng: number;
}

export interface MapMarker extends MapPoint {
    id: string;
    label: string;
}

export interface SadirvanMapProps {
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
    | { type: 'center'; point: MapPoint; zoom?: number };
