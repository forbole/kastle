// The wallet's own Kasseal trades, for the Activity page. kascov lists a
// trade only once it is accepted and names its venue from its own market
// build, so, as lib/braid/pending.ts does for Braid deposits, the swap screen
// records each trade here when its first POST may go out and marks how it
// settled. Activity shows the record until kascov's row for the same txid
// takes its place (lib/activity/kcc20-swap-history.ts applyKassealActivity).

export const KASSEAL_ACTIVITY_KEY = "kasseal_activity";

/** How long a record outlives its trade: kascov has the row long before. */
export const KASSEAL_ACTIVITY_TTL_MS = 7 * 24 * 60 * 60_000;
/** Records kept per store, newest first. */
export const KASSEAL_ACTIVITY_MAX = 50;

/**
 * open: a POST may have reached the node, no outcome yet. landed: `/tx`
 * accepted one. not-sent: none can land. expired: let go unseen or past the
 * hold bound; kascov's row replaces it if it lands after all.
 */
export type KassealActivityState = "open" | "landed" | "not-sent" | "expired";

export type KassealActivityRecord = {
  /** `${pairKey}:${startedAt}`: one per attempt. */
  id: string;
  pairKey: string;
  /** Settings network id. */
  network: string;
  address: string;
  covenantId: string;
  side: "buy" | "sell";
  ticker: string;
  decimals: number;
  /** Base units of the in leg the quote traded (sompi on a buy). */
  amountIn: string;
  /** Base units of the out leg the quote expected. */
  amountOut: string;
  /** Network fee of the quoted build, sompi; absent when unknown. */
  feeSompi?: string;
  startedAt: number;
  /** Every txid posted for the attempt, oldest first. */
  txids: string[];
  /**
   * When the last POST went out (ms): starts the unseen window of a row
   * whose marker went (pending.ts orphanedAttempt). Absent on older rows.
   */
  postedAt?: number;
  state: KassealActivityState;
  /** The txid that landed. */
  txHash?: string;
  /** When the record left open (ms). Absent on older rows. */
  settledAt?: number;
};

type Store = Record<string, KassealActivityRecord>;

const isRecord = (v: unknown): v is KassealActivityRecord => {
  const r = v as KassealActivityRecord;
  return (
    typeof r === "object" &&
    r !== null &&
    typeof r.id === "string" &&
    typeof r.pairKey === "string" &&
    typeof r.address === "string" &&
    typeof r.covenantId === "string" &&
    (r.side === "buy" || r.side === "sell") &&
    Number.isFinite(r.startedAt) &&
    Array.isArray(r.txids) &&
    r.txids.every((t) => typeof t === "string")
  );
};

async function read(now: number): Promise<Store> {
  const raw = (await browser.storage.local.get(KASSEAL_ACTIVITY_KEY))[
    KASSEAL_ACTIVITY_KEY
  ];
  const out: Store = {};
  if (typeof raw !== "object" || raw === null) return out;
  const kept = Object.values(raw as Record<string, unknown>)
    // One bad entry is dropped, never fatal to the rest.
    .filter(isRecord)
    .filter((r) => Math.abs(now - r.startedAt) < KASSEAL_ACTIVITY_TTL_MS)
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, KASSEAL_ACTIVITY_MAX);
  for (const r of kept) out[r.id] = r;
  return out;
}

let queue: Promise<unknown> = Promise.resolve();

// One read-modify-write at a time, across the extension's contexts when the
// Web Locks API is there, as lib/braid/pending.ts does.
function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks)
    return navigator.locks.request(KASSEAL_ACTIVITY_KEY, fn) as Promise<T>;
  const run = queue.then(fn);
  queue = run.catch(() => undefined);
  return run;
}

const watchers = new Set<() => void>();

function update(fn: (store: Store) => void): Promise<void> {
  return exclusive(async () => {
    const store = await read(Date.now());
    fn(store);
    await browser.storage.local.set({ [KASSEAL_ACTIVITY_KEY]: store });
  }).then(() => watchers.forEach((w) => w()));
}

export const kassealActivityId = (pairKey: string, startedAt: number) =>
  `${pairKey}:${startedAt}`;

/** Writes or refreshes one attempt's record (its txids grow per POST). */
export const recordKassealActivity = (record: KassealActivityRecord) =>
  update((s) => {
    const prev = s[record.id];
    // A settled record never goes back to open.
    s[record.id] =
      prev && prev.state !== "open"
        ? {
            ...record,
            state: prev.state,
            txHash: prev.txHash,
            settledAt: prev.settledAt,
          }
        : record;
  });

/**
 * Marks the open record of `pairKey` settled; none open: nothing to do.
 * With `txids` (the attempt's POSTs), only a record that posted one of them:
 * another attempt's open row on the pair never takes this one's outcome or
 * txHash. Rejects when the store cannot be written.
 */
export const settleKassealActivity = (
  pairKey: string,
  state: Exclude<KassealActivityState, "open">,
  txHash?: string,
  txids?: readonly string[],
) =>
  update((s) => {
    const at = Date.now();
    for (const r of Object.values(s)) {
      if (r.pairKey !== pairKey || r.state !== "open") continue;
      if (txids && !r.txids.some((t) => txids.includes(t))) continue;
      r.state = state;
      r.settledAt = at;
      if (txHash) r.txHash = txHash;
    }
  });

/** Every record inside its TTL, newest first. */
export const getKassealActivity = async (): Promise<KassealActivityRecord[]> =>
  Object.values(await read(Date.now()));

/**
 * Calls `fn` whenever a record is written or settles, in this context or
 * another (popup, tab: their writes reach here only through storage), as
 * lib/braid/pending.ts subscribeBraidSwaps does.
 */
export function subscribeKassealActivity(fn: () => void): () => void {
  const changed = (changes: Record<string, unknown>, area: string) => {
    if (area === "local" && KASSEAL_ACTIVITY_KEY in changes) fn();
  };
  watchers.add(fn);
  browser.storage.onChanged?.addListener(changed);
  return () => {
    watchers.delete(fn);
    browser.storage.onChanged?.removeListener(changed);
  };
}

/**
 * Calls `fn` once each time a trade turns landed after this call, wherever
 * it settled (swap screen, root settle watch, another context): the wallet's
 * balances moved. Records already landed when it starts never call it.
 *
 * The rule while no read has succeeded yet (the baseline is unknown, e.g.
 * the first read failed): a landed record counts as new when it settled at
 * or after this call (`settledAt`), so a landing inside that gap still
 * refreshes balances; one that settled before, or carries no `settledAt`
 * (written by an older build), stays silent. Once a read succeeds, the
 * landed ids it saw are the baseline and any id beyond them is new.
 */
export function subscribeKassealLanded(fn: () => void): () => void {
  let on = true;
  const since = Date.now();
  let known: Promise<Set<string> | undefined> = Promise.resolve(undefined);
  const check = () => {
    known = known.then(async (before) => {
      const records = await getKassealActivity().catch(() => undefined);
      if (!records) return before;
      const landed = records.filter((r) => r.state === "landed");
      const fresh = before
        ? landed.some((r) => !before.has(r.id))
        : landed.some((r) => r.settledAt !== undefined && r.settledAt >= since);
      if (on && fresh) fn();
      return new Set(landed.map((r) => r.id));
    });
  };
  check();
  const off = subscribeKassealActivity(check);
  return () => {
    on = false;
    off();
  };
}
