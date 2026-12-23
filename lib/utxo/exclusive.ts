/**
 * Runs one read-change-write at a time, or two callers lose each other's
 * change. The popup and every full tab are documents of their own on the same
 * storage: the Web Locks API spans them all. Without it, a queue still orders
 * the calls of this document.
 */
export function exclusiveBy(lockName: string) {
  let queue: Promise<unknown> = Promise.resolve();
  return <T>(work: () => Promise<T>): Promise<T> => {
    if (typeof navigator !== "undefined" && navigator.locks) {
      return navigator.locks.request(lockName, work) as Promise<T>;
    }
    const run = queue.then(work);
    queue = run.catch(() => undefined);
    return run;
  };
}
