import data from '@/data/timeZones.json';

/**
 * The clock of a place, from a table of our own (scripts/build_time_zones.py). Hermes on iOS has no
 * Intl.DateTimeFormat.formatToParts, and every phone answers from its system's time zone data, which on an old phone
 * misses recent changes (Morocco left summer time in September 2026).
 */

interface ZoneGroup {
    /** Names that share the clock, separated by spaces */
    zones: string;
    /** Minutes ahead of UTC before the first change */
    offset: number;
    /** Pairs of: minutes since the change before it (since 1970 for the first one), the new offset */
    changes?: number[];
}

interface ZoneClock {
    offset: number;
    times: number[];
    offsets: number[];
}

let clocks: Map<string, ZoneClock> | undefined;

const loadClocks = () => {
    const map = new Map<string, ZoneClock>();
    for (const group of data.groups as ZoneGroup[]) {
        const clock: ZoneClock = { offset: group.offset, times: [], offsets: [] };
        const changes = group.changes ?? [];
        let time = 0;
        for (let i = 0; i < changes.length; i += 2) {
            time += changes[i];
            clock.times.push(time);
            clock.offsets.push(changes[i + 1]);
        }
        for (const name of group.zones.split(' ')) map.set(name, clock);
    }
    return map;
};

const clockOf = (zone: string) => {
    clocks ??= loadClocks();
    return clocks.get(zone);
};

export const isKnownZone = (zone: string) => clockOf(zone) !== undefined;

/** Minutes the zone's clock is ahead of UTC at an instant (epoch milliseconds) */
export const zoneOffset = (zone: string, ms: number) => {
    const clock = clockOf(zone);
    if (!clock) throw new Error(`Unknown time zone: ${zone}`);
    const minutes = ms / 60000;
    let i = clock.times.length - 1;
    while (i >= 0 && clock.times[i] > minutes) i--;
    return i < 0 ? clock.offset : clock.offsets[i];
};

/** The zone's calendar day at an instant */
export const zoneDay = (zone: string, ms: number) => {
    const local = new Date(ms + zoneOffset(zone, ms) * 60000);
    return { year: local.getUTCFullYear(), month: local.getUTCMonth() + 1, day: local.getUTCDate() };
};

/** "05:09" on the zone's clock */
export const zoneClock = (zone: string, ms: number) => {
    const local = new Date(ms + zoneOffset(zone, ms) * 60000);
    return `${String(local.getUTCHours()).padStart(2, '0')}:${String(local.getUTCMinutes()).padStart(2, '0')}`;
};
