/** Runs `work` on every item, `size` at a time */
export const inChunks = async <T>(items: T[], work: (item: T) => Promise<unknown>, size = 25) => {
    for (let i = 0; i < items.length; i += size) await Promise.all(items.slice(i, i + size).map(work));
};
