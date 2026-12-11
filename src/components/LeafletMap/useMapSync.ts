import { useEffect, useRef } from 'react';
import type { MapCommand, MapEvent, LeafletMapProps } from './types';

/**
 * Keeps the page in the frame in step with the props: markers, the user's dot and the center are sent once the page
 * is ready and again whenever they change. Returns the handler for the page's messages.
 */
export const useMapSync = (props: LeafletMapProps, post: (command: MapCommand) => void) => {
    const { center, recenter, zoom, markers, user, onPick, onMarkerPress, path, fit, trail } = props;
    const ready = useRef(false);
    const callbacks = useRef({ onPick, onMarkerPress });
    callbacks.current = { onPick, onMarkerPress };
    // The last center the map reported, so a center prop that only echoes it back doesn't move the map
    const reported = useRef<string>('');

    const sendAll = () => {
        post({ type: 'markers', markers: markers ?? [] });
        post({ type: 'user', point: user ?? null });
        if (trail) post({ type: 'trail', points: trail.points });
        if (path) post({ type: 'path', points: path });
        if (fit) post({ type: 'fit', fit });
    };
    const pathKey = JSON.stringify(path ?? null);
    const fitKey = JSON.stringify(fit ?? null);
    const trailKey = JSON.stringify(trail?.points ?? null);

    useEffect(() => {
        if (ready.current) post({ type: 'trail', points: trail?.points ?? [], duration: trail?.duration });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [trailKey]);

    useEffect(() => {
        if (ready.current) post({ type: 'path', points: path ?? [] });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pathKey]);

    useEffect(() => {
        if (ready.current && fit) post({ type: 'fit', fit });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [fitKey]);

    useEffect(() => {
        if (ready.current) post({ type: 'markers', markers: markers ?? [] });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [markers]);

    useEffect(() => {
        if (ready.current) post({ type: 'user', point: user ?? null });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.lat, user?.lng]);

    useEffect(() => {
        if (ready.current && reported.current !== `${center.lat},${center.lng}`) post({ type: 'center', point: center, zoom });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [center.lat, center.lng]);

    // An explicit "go there again": sent even when the center prop is unchanged
    const firstRecenter = useRef(recenter);
    useEffect(() => {
        if (ready.current && recenter !== firstRecenter.current) post({ type: 'center', point: center, zoom });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [recenter]);

    return (event: MapEvent) => {
        if (event.type === 'ready') {
            ready.current = true;
            sendAll();
        } else if (event.type === 'move') {
            reported.current = `${event.lat},${event.lng}`;
            callbacks.current.onPick?.({ lat: event.lat, lng: event.lng });
        } else if (event.type === 'marker') {
            callbacks.current.onMarkerPress?.(event.id);
        }
    };
};
