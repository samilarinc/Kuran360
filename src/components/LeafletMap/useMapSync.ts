import { useEffect, useRef } from 'react';
import { readMapPiece, useMapPacks } from '@/services/mapPacks';
import { createLookingAt } from './lookingAt';
import type { MapCommand, MapEvent, LeafletMapProps } from './types';

/**
 * Keeps the page in the frame in step with the props: markers, the user's dot and the center are sent once the page
 * is ready and again whenever they change. Returns the handler for the page's messages. `answer` hands the page a piece
 * of a downloaded map, or null when it can't be read. The frame loads anew with
 * another `page` or a higher `lives`.
 */
export const useMapSync = (
    props: LeafletMapProps,
    page: string | null,
    post: (command: MapCommand) => void,
    answer: (id: number, data: string | ArrayBuffer | null) => void,
    lives = 0,
) => {
    const { center, recenter, zoom, keepZoom, markers, user, onPick, onMarkerPress, onTap, onHold, onDrag, path, route, region, fit, trail } = props;
    const { installed } = useMapPacks();
    const ready = useRef(false);
    const lookingAt = useRef(createLookingAt()).current;
    const mounted = useRef(false);
    const callbacks = useRef({ onPick, onMarkerPress, onTap, onHold, onDrag });
    callbacks.current = { onPick, onMarkerPress, onTap, onHold, onDrag };
    // The last center the map reported, so a center prop that only echoes it back doesn't move the map
    const reported = useRef<string>('');

    // The page draws nothing before it knows the downloaded maps, so that it doesn't fetch pictures it won't need
    const sendPacks = () => {
        if (!installed) return;
        const packs = Object.values(installed).filter(pack => !region || pack.id === region);
        post({ type: 'packs', packs: packs.map(({ id, version, areas }) => ({ id, version, areas, always: id === region })) });
    };

    const sendAll = () => {
        sendPacks();
        post({ type: 'markers', markers: markers ?? [] });
        post({ type: 'user', point: user ?? null });
        if (trail) post({ type: 'trail', points: trail.points });
        if (path) post({ type: 'path', points: path });
        if (route) post({ type: 'route', ...route });
        const look = lookingAt.onLoad({ point: center, zoom }, fit);
        if (look) post(look);
    };
    const pathKey = JSON.stringify(path ?? null);
    const fitKey = JSON.stringify(fit ?? null);
    const trailKey = JSON.stringify(trail?.points ?? null);

    useEffect(() => {
        if (ready.current) sendPacks();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [installed, region]);

    useEffect(() => {
        if (ready.current) post({ type: 'route', points: route?.points ?? [], gaps: route?.gaps ?? [] });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [route]);

    useEffect(() => {
        if (ready.current) post({ type: 'trail', points: trail?.points ?? [], duration: trail?.duration });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [trailKey]);

    useEffect(() => {
        if (ready.current) post({ type: 'path', points: path ?? [] });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pathKey]);

    useEffect(() => {
        if (ready.current) post({ type: 'markers', markers: markers ?? [] });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [markers]);

    useEffect(() => {
        if (ready.current) post({ type: 'user', point: user ?? null });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.lat, user?.lng, user?.accuracy]);

    useEffect(() => {
        if (!mounted.current) return;
        lookingAt.asked('center', ready.current);
        if (ready.current && reported.current !== `${center.lat},${center.lng}`) post({ type: 'center', point: center, zoom: keepZoom ? undefined : zoom });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [center.lat, center.lng]);

    // An explicit "go there again": sent even when the center prop is unchanged
    useEffect(() => {
        if (!mounted.current) return;
        lookingAt.asked('center', ready.current);
        if (ready.current) post({ type: 'center', point: center, zoom });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [recenter]);

    // After the center, so that the fit wins when both change at once
    useEffect(() => {
        if (!mounted.current || !fit) return;
        lookingAt.asked('fit', ready.current);
        if (ready.current) post({ type: 'fit', fit });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [fitKey]);

    useEffect(() => { mounted.current = true; }, []);
    useEffect(() => { ready.current = false; }, [page, lives]);

    return (event: MapEvent) => {
        if (event.type === 'ready') {
            ready.current = true;
            sendAll();
        } else if (event.type === 'move') {
            reported.current = `${event.lat},${event.lng}`;
            lookingAt.moved({ point: { lat: event.lat, lng: event.lng }, zoom: event.zoom });
            callbacks.current.onPick?.({ lat: event.lat, lng: event.lng });
        } else if (event.type === 'marker') {
            callbacks.current.onMarkerPress?.(event.id);
        } else if (event.type === 'drag') {
            callbacks.current.onDrag?.();
        } else if (event.type === 'tap') {
            callbacks.current.onTap?.({ lat: event.lat, lng: event.lng }, event.places);
        } else if (event.type === 'hold') {
            callbacks.current.onHold?.({ lat: event.lat, lng: event.lng });
        } else if (event.type === 'bytes') {
            readMapPiece(event.pack, event.offset, event.length).then(data => answer(event.id, data), () => answer(event.id, null));
        }
    };
};
