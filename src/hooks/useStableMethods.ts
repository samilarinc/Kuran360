import { useRef, useState } from 'react';

/**
 * The same object of functions on every render, each calling the latest one passed in. For context values and
 * memoized rows, where a new function on every render would redraw everything that reads it.
 */
export const useStableMethods = <T extends object>(methods: T): T => {
    const latest = useRef(methods);
    latest.current = methods;
    const [stable] = useState(() => Object.fromEntries(
        Object.keys(methods).map(key => [key, (...args: unknown[]) => (latest.current as any)[key](...args)]),
    ) as T);
    return stable;
};
