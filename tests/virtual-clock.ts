import type { SweepClock } from "@/lib/consolidate";

/** Timers that fire only when advance() reaches them. */
export const virtualClock = () => {
  let time = 0;
  let lastId = 0;
  const timers = new Map<unknown, { at: number; fn: () => void }>();
  const flush = () => new Promise<void>((r) => setImmediate(r));
  return {
    now: () => time,
    setTimeout: (fn: () => void, ms: number) => {
      timers.set(++lastId, { at: time + ms, fn });
      return lastId;
    },
    clearTimeout: (id: unknown) => void timers.delete(id),
    pending: () => timers.size,
    flush,
    advance: async (ms: number) => {
      const end = time + ms;
      await flush();
      for (;;) {
        const [next] = [...timers]
          .filter(([, timer]) => timer.at <= end)
          .sort(([, a], [, b]) => a.at - b.at);
        if (!next) break;
        const [id, { at, fn }] = next;
        timers.delete(id);
        time = at;
        fn();
        await flush();
      }
      time = end;
    },
  } satisfies SweepClock & Record<string, unknown>;
};
