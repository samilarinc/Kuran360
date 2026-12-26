type Row = { key: string; [field: string]: unknown };
type Request = { result?: unknown; error?: unknown; onsuccess?: (event: unknown) => void; onerror?: () => void; onupgradeneeded?: (event: unknown) => void };

/** The part of IndexedDB that src/data/quranData.ts uses, in memory; a closed app is a new module on the same instance */
export class MemoryIndexedDb {
    readonly databases = new Map<string, Map<string, Map<string, Row>>>();
    readonly deleted: string[] = [];
    /** Writes let through before the disk is full */
    writesLeft = Infinity;

    readonly keyRange = { only: (value: unknown) => value };

    private answer(request: Request, result: () => unknown) {
        setImmediate(() => {
            request.result = result();
            request.onsuccess?.({ target: request });
        });
        return request;
    }

    open(name: string) {
        const request: Request = {};
        setImmediate(() => {
            const isNew = !this.databases.has(name);
            const stores = this.databases.get(name) ?? new Map<string, Map<string, Row>>();
            this.databases.set(name, stores);
            request.result = {
                objectStoreNames: { contains: (store: string) => stores.has(store) },
                createObjectStore: (store: string) => { stores.set(store, new Map()); return { createIndex: () => { } }; },
                transaction: () => this.transaction(stores),
            };
            if (isNew) request.onupgradeneeded?.({ target: request });
            request.onsuccess?.({ target: request });
        });
        return request;
    }

    deleteDatabase(name: string) {
        this.deleted.push(name);
        return this.answer({}, () => this.databases.delete(name));
    }

    private transaction(stores: Map<string, Map<string, Row>>) {
        const transaction: { error: Error | null; oncomplete?: () => void; onabort?: () => void; objectStore: (name: string) => unknown } = {
            error: null,
            objectStore: name => {
                const rows = stores.get(name)!;
                return {
                    get: (key: string) => this.answer({}, () => rows.get(key)),
                    count: () => this.answer({}, () => rows.size),
                    delete: (key: string) => this.answer({}, () => rows.delete(key)),
                    put: (row: Row) => {
                        if (this.writesLeft-- <= 0) transaction.error = new Error('QuotaExceededError');
                        else rows.set(row.key, row);
                        return this.answer({}, () => row.key);
                    },
                    index: (field: string) => ({
                        openCursor: (value: unknown) => {
                            const found = [...rows.values()].filter(row => row[field] === value);
                            const request: Request = {};
                            const next = () => {
                                const row = found.shift();
                                this.answer(request, () => (row ? { value: row, continue: next } : null));
                            };
                            next();
                            return request;
                        },
                    }),
                };
            },
        };
        setImmediate(() => (transaction.error ? transaction.onabort?.() : transaction.oncomplete?.()));
        return transaction;
    }
}
