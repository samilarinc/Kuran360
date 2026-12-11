/**
 * Runs tasks one after another. For read-modify-write of a stored value: two at once would both read the old
 * value and one write would be lost. A failed task does not stop the ones after it.
 */
export const createSerialQueue = () => {
    let queue: Promise<unknown> = Promise.resolve();
    return <T>(task: () => Promise<T>): Promise<T> => {
        const run = queue.then(task, task);
        queue = run.catch(() => { });
        return run;
    };
};
