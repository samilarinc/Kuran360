import { StyleProp, ViewStyle } from 'react-native';
import type { MapPack, MapRegionId } from '@/services/mapPacks';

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
    /** Change it to fly to the same points again (after the user panned away) */
    turn?: number;
    /** Seconds the flight takes; 1.4 when not given */
    duration?: number;
}

/** A solid line through the places visited so far; a newly added last point is drawn growing out over duration seconds */
export interface MapTrail {
    points: MapPoint[];
    duration?: number;
}

/** The user's position; a circle shows how far off it may be */
export interface MapUser extends MapPoint {
    /** In metres */
    accuracy?: number;
}

/** A route along streets; the gaps are the dotted pieces between its ends and the nearest way */
export interface MapRoute {
    points: MapPoint[];
    gaps: [MapPoint, MapPoint][];
}

/** A wash over the tiles: aged paper, or darkened for the dark themes */
export type MapTint = 'antique' | 'night';

export interface LeafletMapProps {
    /** Where the map opens; later changes move it */
    center: MapPoint;
    /** Bump to move the map back to `center` even when it hasn't changed (after the user panned away) */
    recenter?: number;
    zoom?: number;
    /** A changed center then only moves the map; the zoom is set again with `recenter` */
    keepZoom?: boolean;
    markers?: MapMarker[];
    /** The user's own position, drawn as a dot */
    user?: MapUser | null;
    /** A fixed pin in the middle: the map moves under it and reports the point beneath */
    picking?: boolean;
    onPick?: (point: MapPoint) => void;
    onMarkerPress?: (id: string) => void;
    /** A dashed line through these points, e.g. a journey */
    path?: MapPoint[];
    route?: MapRoute | null;
    /** Draws from this downloaded map wherever the map goes; otherwise only where a downloaded one covers the middle */
    region?: MapRegionId;
    /** A tap beside the markers, with the ids of the downloaded map's places around it */
    onTap?: (point: MapPoint, places: number[]) => void;
    /** A long press */
    onHold?: (point: MapPoint) => void;
    /** The user moved the map by hand */
    onDrag?: () => void;
    /** A journey so far, drawn under the markers */
    trail?: MapTrail;
    /** Later changes fly the map to these points */
    fit?: MapFit;
    tint?: MapTint;
    style?: StyleProp<ViewStyle>;
}

/** A message from the page inside the frame */
export type MapEvent =
    | { type: 'ready' }
    | { type: 'move'; lat: number; lng: number; zoom: number }
    | { type: 'marker'; id: string }
    | { type: 'drag' }
    | { type: 'tap'; lat: number; lng: number; places: number[] }
    | { type: 'hold'; lat: number; lng: number }
    /** The page needs a piece of a downloaded map */
    | { type: 'bytes'; id: number; pack: MapRegionId; offset: number; length: number };

/** A message to the page inside the frame */
export type MapCommand =
    | { type: 'markers'; markers: MapMarker[] }
    | { type: 'user'; point: MapUser | null }
    | { type: 'packs'; packs: (Pick<MapPack, 'id' | 'version' | 'areas'> & { always: boolean })[] }
    | { type: 'route'; points: MapPoint[]; gaps: [MapPoint, MapPoint][] }
    | { type: 'center'; point: MapPoint; zoom?: number }
    | { type: 'path'; points: MapPoint[] }
    | { type: 'trail'; points: MapPoint[]; duration?: number }
    | { type: 'fit'; fit: MapFit };
