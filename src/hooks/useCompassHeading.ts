import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as Location from 'expo-location';
import { normalizeDegrees, shortestAngleDelta } from '@/utils/qibla';

export type CompassStatus = 'idle' | 'starting' | 'active' | 'unsupported' | 'denied';

// Low-pass factor: lower is smoother but laggier. Sensors report ~60 times a second and jitter.
const SMOOTHING = 0.25;

/**
 * Device heading in degrees clockwise from north, or null until a reading arrives.
 * Native uses expo-location's heading (true north when a fix is known); web uses the
 * DeviceOrientation events (iOS Safari needs a user gesture, so call `start` from a press).
 */
export const useCompassHeading = () => {
    const [heading, setHeading] = useState<number | null>(null);
    const [status, setStatus] = useState<CompassStatus>('idle');
    // Native only: the sensor reports low accuracy or no calibration (web has no accuracy value)
    const [needsCalibration, setNeedsCalibration] = useState(false);
    const stopRef = useRef<(() => void) | null>(null);
    // Bumped on every start and stop, so a subscription that arrives after a newer start or a stop is dropped
    const generationRef = useRef(0);
    // Set once the screen unmounts, so a start that comes in late (after a slow GPS fix) does nothing
    const unmountedRef = useRef(false);
    const smoothedRef = useRef<number | null>(null);

    const push = useCallback((raw: number) => {
        const previous = smoothedRef.current;
        const next = previous === null
            ? normalizeDegrees(raw)
            : normalizeDegrees(previous + shortestAngleDelta(previous, raw) * SMOOTHING);
        smoothedRef.current = next;
        setHeading(next);
    }, []);

    const stop = useCallback(() => {
        generationRef.current += 1;
        stopRef.current?.();
        stopRef.current = null;
    }, []);

    const startNative = useCallback(async () => {
        const generation = generationRef.current;
        const subscription = await Location.watchHeadingAsync(({ trueHeading, magHeading, accuracy }) => {
            // 0 = uncalibrated, 1 = low, 2 = medium, 3 = high
            setNeedsCalibration(accuracy <= 1);
            push(trueHeading >= 0 ? trueHeading : magHeading);
        });
        // The screen closed (or the compass restarted) while the sensor was starting
        if (unmountedRef.current || generation !== generationRef.current) {
            subscription.remove();
            return;
        }
        stopRef.current = () => subscription.remove();
        setStatus('active');
    }, [push]);

    const startWeb = useCallback(async () => {
        const win = globalThis as any;
        const OrientationEvent = win.DeviceOrientationEvent;
        if (!OrientationEvent) {
            setStatus('unsupported');
            return;
        }

        const generation = generationRef.current;
        if (typeof OrientationEvent.requestPermission === 'function') {
            const result = await OrientationEvent.requestPermission();
            if (unmountedRef.current || generation !== generationRef.current) return;
            if (result !== 'granted') {
                setStatus('denied');
                return;
            }
        }

        let received = false;
        const onOrientation = (event: any) => {
            // iOS Safari reports the compass heading directly. Elsewhere an absolute
            // alpha is the device's counter-clockwise rotation from north.
            let value: number | null = null;
            if (typeof event.webkitCompassHeading === 'number') {
                value = event.webkitCompassHeading;
            } else if (event.absolute && typeof event.alpha === 'number') {
                value = 360 - event.alpha;
            }
            if (value === null) return;
            if (!received) setStatus('active');
            received = true;
            push(value);
        };

        // Chrome on Android only reports an absolute alpha on the dedicated event.
        const eventName = 'ondeviceorientationabsolute' in win ? 'deviceorientationabsolute' : 'deviceorientation';
        win.addEventListener(eventName, onOrientation, true);
        // Desktop browsers expose the API but never fire it.
        const timeout = setTimeout(() => {
            if (!received) setStatus('unsupported');
        }, 2000);
        stopRef.current = () => {
            clearTimeout(timeout);
            win.removeEventListener(eventName, onOrientation, true);
        };
    }, [push]);

    const start = useCallback(async () => {
        if (unmountedRef.current) return;
        stop();
        smoothedRef.current = null;
        setHeading(null);
        setNeedsCalibration(false);
        setStatus('starting');
        try {
            if (Platform.OS === 'web') {
                await startWeb();
            } else {
                await startNative();
            }
        } catch (error) {
            console.error('Error starting compass:', error);
            if (!unmountedRef.current) setStatus('unsupported');
        }
    }, [stop, startWeb, startNative]);

    useEffect(() => {
        unmountedRef.current = false;
        return () => {
            unmountedRef.current = true;
            stop();
        };
    }, [stop]);

    return { heading, status, needsCalibration, start, stop };
};
