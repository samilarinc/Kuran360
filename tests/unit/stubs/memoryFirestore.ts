/**
 * The part of Firestore (as '@/services/firestore' exports it) the service tests use, kept in memory.
 * Security rules are not simulated: a test refuses what it wants refused through `fail`.
 */
type Data = Record<string, any>;

export class Timestamp {
    constructor(private ms: number) { }
    static fromMillis(ms: number) { return new Timestamp(ms); }
    toMillis() { return this.ms; }
}

const SERVER_TIME = { sentinel: 'serverTimestamp' };
const DOC_ID = { sentinel: 'documentId' };
class Increment { constructor(public by: number) { } }

export const serverTimestamp = () => SERVER_TIME;
export const documentId = () => DOC_ID;
export const increment = (by: number) => new Increment(by);

export const docs = new Map<string, Data>();
/** Every write that reached the store */
export const writes: { op: 'set' | 'update' | 'delete'; path: string }[] = [];
export const control: {
    /** No server: reads from it and writes fail */
    offline: boolean;
    /** Returns the error an operation should fail with */
    fail: (op: 'read' | 'set' | 'update' | 'delete', path: string) => Error | undefined;
} = { offline: false, fail: () => undefined };

const check = (op: 'read' | 'set' | 'update' | 'delete', path: string) => {
    if (control.offline) throw Object.assign(new Error('offline'), { code: 'unavailable' });
    const error = control.fail(op, path);
    if (error) throw error;
};

const isMap = (value: unknown): value is Data => !!value && Object.getPrototypeOf(value) === Object.getPrototypeOf({});

const store = (value: any, old: any, merge: boolean): any => {
    if (value === undefined) throw new Error('Firestore refuses undefined');
    if (value === SERVER_TIME) return Timestamp.fromMillis(Date.now());
    if (value instanceof Increment) return (typeof old === 'number' ? old : 0) + value.by;
    if (Array.isArray(value)) return value.map(item => store(item, undefined, false));
    if (!isMap(value)) return value;
    const result: Data = merge && isMap(old) ? { ...old } : {};
    for (const [key, item] of Object.entries(value)) result[key] = store(item, isMap(old) ? old[key] : undefined, merge);
    return result;
};

const copy = (value: any): any => {
    if (Array.isArray(value)) return value.map(copy);
    if (!isMap(value)) return value;
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, copy(item)]));
};

let nextId = 0;

export const collection = (_db: unknown, ...segments: string[]) => ({ type: 'collection' as const, path: segments.join('/') });

const ref = (path: string) => ({ type: 'document' as const, path, id: path.slice(path.lastIndexOf('/') + 1) });
type Ref = ReturnType<typeof ref>;

export const doc = (parent: any, ...segments: string[]): Ref => {
    if (parent?.type !== 'collection') return ref(segments.join('/'));
    return ref(`${parent.path}/${segments.length ? segments.join('/') : `auto${++nextId}`}`);
};

const snapshot = (reference: Ref, metadata = { fromCache: false, hasPendingWrites: false }) => {
    const data = docs.get(reference.path);
    return { id: reference.id, ref: reference, metadata, exists: () => data !== undefined, data: () => copy(data) };
};

type Listener = { path: string; next: (snap: ReturnType<typeof snapshot>) => void };
const listeners = new Set<Listener>();

/** Gives the document's listeners its current state */
export const emit = (path: string, metadata = { fromCache: false, hasPendingWrites: false }) => {
    listeners.forEach(listener => { if (listener.path === path) listener.next(snapshot(ref(path), metadata)); });
};

export const onSnapshot = (reference: Ref, _options: unknown, next: Listener['next']) => {
    const listener = { path: reference.path, next };
    listeners.add(listener);
    queueMicrotask(() => { if (listeners.has(listener)) next(snapshot(reference, { fromCache: control.offline, hasPendingWrites: false })); });
    return () => { listeners.delete(listener); };
};

/** A write made by someone else: stored as is, and listeners hear of it */
export const seed = (path: string, data: Data | null) => {
    if (data === null) docs.delete(path);
    else docs.set(path, data);
    emit(path);
};

export const read = (path: string) => copy(docs.get(path));

const apply = (op: 'set' | 'update' | 'delete', path: string, data?: Data, merge = false) => {
    if (op === 'delete') docs.delete(path);
    else if (op === 'set') docs.set(path, store(data, docs.get(path), merge));
    else {
        const old = docs.get(path);
        if (!old) throw Object.assign(new Error('not-found'), { code: 'not-found' });
        docs.set(path, { ...old, ...store(data, undefined, false) });
    }
    writes.push({ op, path });
    queueMicrotask(() => emit(path));
};

export const getDoc = async (reference: Ref) => {
    check('read', reference.path);
    return snapshot(reference);
};

export const setDoc = async (reference: Ref, data: Data, options?: { merge?: boolean }) => {
    check('set', reference.path);
    apply('set', reference.path, data, options?.merge);
};

export const updateDoc = async (reference: Ref, data: Data) => {
    check('update', reference.path);
    apply('update', reference.path, data);
};

export const deleteDoc = async (reference: Ref) => {
    check('delete', reference.path);
    apply('delete', reference.path);
};

type Constraint = { kind: string; args: any[] };
const constraint = (kind: string) => (...args: any[]): Constraint => ({ kind, args });
export const where = constraint('where');
export const orderBy = constraint('orderBy');
export const limit = constraint('limit');
export const startAt = constraint('startAt');
export const startAfter = constraint('startAfter');
export const endAt = constraint('endAt');

export const query = (source: { path: string }, ...constraints: Constraint[]) => ({ type: 'query' as const, path: source.path, constraints });

export const getDocs = async (source: { path: string; constraints?: Constraint[] }) => {
    check('read', source.path);
    const depth = source.path.split('/').length + 1;
    let found = [...docs.keys()]
        .filter(path => path.startsWith(`${source.path}/`) && path.split('/').length === depth)
        .sort()
        .map(path => snapshot(ref(path)));
    const constraints = source.constraints ?? [];
    for (const { kind, args: [field, op, value] } of constraints) {
        if (kind !== 'where') continue;
        found = found.filter(item => {
            const actual = field === DOC_ID ? item.id : item.data()[field];
            return op === 'in' ? value.includes(actual) : actual === value;
        });
    }
    const order = constraints.find(c => c.kind === 'orderBy');
    if (order) {
        const [field, direction] = order.args;
        const sign = direction === 'desc' ? -1 : 1;
        const compare = (a: any, b: any) => (a < b ? -sign : a > b ? sign : 0);
        const valueOf = (item: (typeof found)[number]) => {
            const value = item.data()[field];
            return value instanceof Timestamp ? value.toMillis() : value;
        };
        found = found.filter(item => valueOf(item) !== undefined).sort((a, b) => compare(valueOf(a), valueOf(b)));
        for (const { kind, args: [cursor] } of constraints) {
            if (cursor?.ref && kind === 'startAfter') found = found.slice(found.findIndex(item => item.ref.path === cursor.ref.path) + 1);
            else if (kind === 'startAt') found = found.filter(item => compare(valueOf(item), cursor) >= 0);
            else if (kind === 'startAfter') found = found.filter(item => compare(valueOf(item), cursor) > 0);
            else if (kind === 'endAt') found = found.filter(item => compare(valueOf(item), cursor) <= 0);
        }
    }
    const max = constraints.find(c => c.kind === 'limit');
    if (max) found = found.slice(0, max.args[0]);
    return { docs: found };
};

export const getDocsFromServer = getDocs;

const writeQueue = () => {
    const queue: [op: 'set' | 'update' | 'delete', path: string, data?: Data][] = [];
    const writer = {
        set: (reference: Ref, data: Data) => { queue.push(['set', reference.path, data]); return writer; },
        update: (reference: Ref, data: Data) => { queue.push(['update', reference.path, data]); return writer; },
        delete: (reference: Ref) => { queue.push(['delete', reference.path]); return writer; },
    };
    // All or nothing: every write is checked before the first is made
    const commit = async () => {
        for (const [op, path] of queue) {
            check(op, path);
            if (op === 'update' && !docs.has(path)) throw Object.assign(new Error('not-found'), { code: 'not-found' });
        }
        queue.forEach(([op, path, data]) => apply(op, path, data));
    };
    return { writer, commit, size: () => queue.length };
};

export const writeBatch = (_db: unknown) => {
    const { writer, commit } = writeQueue();
    return Object.assign(writer, { commit });
};

export const runTransaction = async <T>(_db: unknown, update: (transaction: any) => Promise<T>): Promise<T> => {
    if (control.offline) throw Object.assign(new Error('offline'), { code: 'unavailable' });
    const { writer, commit, size } = writeQueue();
    const result = await update(Object.assign(writer, {
        get: async (reference: Ref) => {
            if (size()) throw new Error('Firestore transactions require all reads before all writes');
            return getDoc(reference);
        },
    }));
    await commit();
    return result;
};

export const waitForPendingWrites = async () => { };
export const clearIndexedDbPersistence = async () => { };
