// Kasseal trades whose POST may have reached the node. Mobile keeps the
// attempt in memory; a popup dies on blur, and with it the pinned coins that
// stop a retry from funding a second trade. So each open attempt lives in
// browser.storage.local, written before its first POST (trade.ts persist)
// and cleared once the trade is known to have landed or to never land.
import {
  decodeKassealAttempt,
  encodeKassealAttempt,
  kassealTxSeen,
  matchesKassealIntent,
  newKassealAttempt,
  readKassealAttempt,
  settleKassealAttempt,
  submitKassealTrade,
  type KassealAttempt,
  type KassealIntent,
  type KassealSubmissionDeps,
  type StoredKassealAttempt,
} from "./trade";
import {
  getKassealActivity,
  settleKassealActivity,
  subscribeKassealActivity,
} from "./activity";
import { fetchTxStatus, kassealBaseUrl, kassealNetworkOf } from "./api";

// New prefix: legacy-cleanup.ts deletes "kasseal_attempts" on every boot.
// One storage key per trade, so no write ever reads another's record.
export const KASSEAL_PENDING_PREFIX = "kasseal_pending:";

/**
 * Mobile's wording for a confirm refused while the pair is held. The confirm
 * button's own label is the one settling sentence (l1SettlingLabel).
 */
export const KASSEAL_PENDING_COPY =
  "A Kasseal swap on this pair is still settling. Check Activity.";

/** One trade per account and token on a network: the pair a pending blocks. */
export const kassealTradeKey = (
  network: string,
  address: string,
  covenantId: string,
) => `${KASSEAL_PENDING_PREFIX}${network}:${address}:${covenantId}`;

/** The open attempt for this trade, if a POST of it may have reached the node. */
export async function loadKassealAttempt(
  key: string,
): Promise<KassealAttempt | undefined> {
  const stored = (await browser.storage.local.get(key))[key] as
    | StoredKassealAttempt
    | undefined;
  return stored && decodeKassealAttempt(stored);
}

const markerWatchers = new Set<(key: string) => void>();

export async function saveKassealAttempt(key: string, attempt: KassealAttempt) {
  await browser.storage.local.set({ [key]: encodeKassealAttempt(attempt) });
  markerWatchers.forEach((w) => w(key));
}

export async function clearKassealAttempt(key: string) {
  await browser.storage.local.remove(key);
  markerWatchers.forEach((w) => w(key));
}

/**
 * Calls `fn(key)` whenever a marker is written or removed, in this context
 * or another (storage.onChanged, as subscribeKassealActivity does): a marker
 * saved with no Activity write still reaches the settle watch.
 */
export function subscribeKassealMarkers(fn: (key: string) => void): () => void {
  const changed = (changes: Record<string, unknown>, area: string) => {
    if (area !== "local") return;
    for (const k of Object.keys(changes))
      if (k.startsWith(KASSEAL_PENDING_PREFIX)) fn(k);
  };
  markerWatchers.add(fn);
  browser.storage.onChanged?.addListener(changed);
  return () => {
    markerWatchers.delete(fn);
    browser.storage.onChanged?.removeListener(changed);
  };
}

const markerQueues = new Map<string, Promise<unknown>>();

// Marker writes that depend on what they replace run one at a time per pair,
// across the extension's contexts when the Web Locks API is there, as
// activity.ts exclusive does for the Activity store.
function markerLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks)
    return navigator.locks.request(`lock:${key}`, fn) as Promise<T>;
  const run = (markerQueues.get(key) ?? Promise.resolve()).then(fn);
  markerQueues.set(
    key,
    run.catch(() => undefined),
  );
  return run;
}

/** Which attempt a marker is: its start, or its POSTs on a record from before startedAt. */
const identityOf = (a: KassealAttempt | undefined) =>
  a === undefined
    ? undefined
    : a.startedAt !== undefined
      ? `t:${a.startedAt}`
      : `p:${a.posted.join(",")}`;

/**
 * Writes `next` (removes the marker when undefined) only while the stored
 * marker is still the attempt `expected` (none stored when undefined). False,
 * with nothing written, when another attempt took the pair meanwhile.
 */
async function replaceKassealAttempt(
  key: string,
  expected: KassealAttempt | undefined,
  next: KassealAttempt | undefined,
): Promise<boolean> {
  return markerLock(key, async () => {
    if (identityOf(await loadKassealAttempt(key)) !== identityOf(expected))
      return false;
    if (next) await saveKassealAttempt(key, next);
    else await clearKassealAttempt(key);
    return true;
  });
}

/**
 * Stores a confirm's new attempt for `key` before anything is signed. False,
 * with nothing written, while the pair is held: by a marker, or by an open
 * Activity row whose marker went (orphanedAttempt), which may still land.
 */
export const createKassealAttempt = (key: string, attempt: KassealAttempt) =>
  markerLock(key, async () => {
    if ((await loadKassealAttempt(key)) || (await orphanedAttempt(key)))
      return false;
    await saveKassealAttempt(key, attempt);
    return true;
  });

/**
 * A confirm's submission deps for `key`, with `attempt` its own (updated in
 * place). Every POST is preceded by a marker save that restarts the unseen
 * window, and every `/tx` read that sees a POST alive restarts it again, so
 * a look after the confirm never counts time the confirm saw it alive.
 */
export function kassealMarkerDeps(
  deps: KassealSubmissionDeps,
  key: string,
  attempt: KassealAttempt,
  wallNow: () => number = Date.now,
): KassealSubmissionDeps {
  return {
    ...deps,
    persist: async (a) => {
      attempt.unseenSince = wallNow();
      await saveKassealAttempt(key, { ...a, unseenSince: attempt.unseenSince });
      await deps.persist?.(a);
    },
    status: async (txid, signal) => {
      const s = await deps.status(txid, signal);
      if (kassealTxSeen(s)) {
        attempt.unseenSince = wallNow();
        // Only over this attempt's own marker: one another context already
        // settled and cleared stays cleared. A failed write only leaves the
        // window older; the hold bound still ends it.
        await replaceKassealAttempt(key, attempt, attempt).catch(
          () => undefined,
        );
      }
      return s;
    },
  };
}

/** How often an open attempt asks `/tx` again while the screen is up. */
export const KASSEAL_POLL_MS = 3_000;
/**
 * How long `/tx` may answer `unknown` for every POST still alive before the
 * trade ends as not sent (mobile's bound). Kasseal's indexer records every
 * accepted transaction, wherever it was sent, and `/tx` reports one in the
 * mempool as `submitted`: ten minutes of 404s mean no node holds it. The
 * window runs from the last POST or the last read that saw one alive
 * (KassealAttempt.unseenSince), never from when the attempt started.
 */
export const KASSEAL_UNSEEN_GIVE_UP_MS = 10 * 60_000;
/** The longest any attempt holds its pair, whatever `/tx` says (mobile's bound). */
export const KASSEAL_HOLD_MAX_MS = 30 * 60_000;
/** One `/tx` read during a settle; past it the read counts as unanswered. */
export const KASSEAL_STATUS_TIMEOUT_MS = 10_000;

/**
 * landed: `/tx` accepted a POST. not-sent: none can land: every POST dead,
 * or none of them seen alive by `/tx` for KASSEAL_UNSEEN_GIVE_UP_MS since
 * the last POST or live sighting.
 * expired: the pair is let go past KASSEAL_HOLD_MAX_MS though the trade may
 * still land. open: still held.
 */
export type KassealPendingOutcome = "landed" | "not-sent" | "expired" | "open";

/**
 * `status` bounded: a read that never answers is unanswered, never a hang,
 * and its request is aborted with it, so an unresponsive node does not
 * collect one open request per look.
 */
const boundedStatus =
  (status: KassealSubmissionDeps["status"], ms: number) =>
  (txid: string): ReturnType<KassealSubmissionDeps["status"]> => {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    return Promise.race([
      status(txid, abort.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error("/tx read timed out"));
          abort.abort();
        }, ms);
      }),
    ]).finally(() => clearTimeout(timer));
  };

/**
 * The attempt an open Activity row of `key` stands for when its marker is
 * gone (a build before this one cleared the marker on a failed row write).
 * Its txids are what it posted; its unseen window starts at its last POST
 * (`postedAt`), and on rows that predate `postedAt`, at its start.
 */
async function orphanedAttempt(
  key: string,
): Promise<KassealAttempt | undefined> {
  const rows = (await getKassealActivity()).filter(
    (r) => r.pairKey === key && r.state === "open",
  );
  if (rows.length === 0) return undefined;
  const dated = rows.some((r) => r.postedAt !== undefined);
  return {
    posted: [...new Set(rows.flatMap((r) => r.txids))],
    startedAt: Math.min(...rows.map((r) => r.startedAt)),
    ...(dated
      ? { unseenSince: Math.max(...rows.map((r) => r.postedAt ?? r.startedAt)) }
      : {}),
  };
}

/**
 * Asks `/tx` about the trade `key` holds, as a reopened popup, the root
 * layout's settle watch and the swap screen do, and ends it once it landed,
 * cannot land, or held its pair past the bounds. The lock and the Activity
 * row move together: the row is settled first and the marker cleared after,
 * so a pair is never free while its row says Pending. A row left Pending
 * with no marker (orphanedAttempt) gets its marker back before `/tx` is
 * asked, unless a confirm stored a newer attempt first, and is then read the
 * same way. Every marker write here applies only while the marker is still
 * the attempt this look read, so a newer one is never overwritten or
 * cleared. A failed row write throws with the marker kept, for the next look
 * to retry. Never builds, signs or posts.
 *
 * not-sent from silence needs the unseen window (KassealAttempt.unseenSince)
 * to have run its full KASSEAL_UNSEEN_GIVE_UP_MS; a read that sees a POST
 * alive restarts it, and a clock behind it has not seen the window pass. A
 * record from before `unseenSince` existed is judged by its age, as before;
 * one from before `startedAt` existed is stamped now, so its bounds start
 * from the first look.
 */
export async function settlePendingKasseal(
  key: string,
  status: KassealSubmissionDeps["status"],
  now: () => number = Date.now,
  readMs: number = KASSEAL_STATUS_TIMEOUT_MS,
): Promise<KassealPendingOutcome | undefined> {
  let attempt = await loadKassealAttempt(key);
  if (!attempt) {
    const orphan = await orphanedAttempt(key);
    if (!orphan) return undefined;
    // Held again before the read; a newer marker is left whole and followed
    // by its own look, its pair held meanwhile.
    if (!(await replaceKassealAttempt(key, undefined, orphan))) return "open";
    attempt = orphan;
  }
  const reading = await readKassealAttempt(
    attempt,
    boundedStatus(status, readMs),
  );
  let outcome: KassealPendingOutcome = reading.outcome;
  if (outcome === "open") {
    const t = now();
    if (attempt.startedAt === undefined) {
      await replaceKassealAttempt(key, attempt, {
        ...attempt,
        startedAt: t,
        unseenSince: t,
      });
      return "open";
    }
    // Either side of `now`, so a clock that moved back cannot hold the pair.
    const age = Math.abs(t - attempt.startedAt);
    const unseenFor =
      attempt.unseenSince === undefined ? age : t - attempt.unseenSince;
    const unseen = reading.answered && !reading.seen;
    if (unseen && unseenFor >= KASSEAL_UNSEEN_GIVE_UP_MS) outcome = "not-sent";
    else if (age >= KASSEAL_HOLD_MAX_MS) outcome = "expired";
    else if (reading.seen)
      await replaceKassealAttempt(key, attempt, { ...attempt, unseenSince: t });
  }
  if (outcome === "open") return outcome;
  if (attempt.posted.length > 0)
    await settleKassealActivity(key, outcome, reading.landed, attempt.posted);
  await replaceKassealAttempt(key, attempt, undefined);
  return outcome;
}

// Pairs a screen of this context follows itself (the swap screen's watcher,
// a confirm in flight): watchKassealSettlement leaves them to it, so the
// screen still says how its trade settled and never races its own confirm.
const held = new Map<string, number>();

/** Keeps watchKassealSettlement off `key` here until the returned call. */
export function holdKassealPair(key: string): () => void {
  held.set(key, (held.get(key) ?? 0) + 1);
  let done = false;
  return () => {
    if (done) return;
    done = true;
    const n = (held.get(key) ?? 1) - 1;
    if (n > 0) held.set(key, n);
    else held.delete(key);
  };
}

/** `/tx` of a settings network id; none where Kasseal does not run. */
export type KassealStatusOf = (
  network: string,
) => KassealSubmissionDeps["status"] | undefined;

export const kassealTxStatusOf: KassealStatusOf = (network) => {
  const net = kassealNetworkOf(network);
  return net
    ? (txid, signal) =>
        fetchTxStatus(kassealBaseUrl(net), txid, undefined, signal)
    : undefined;
};

/** The settings network id a marker key names (kassealTradeKey). */
const networkOfKey = (key: string) =>
  key.slice(KASSEAL_PENDING_PREFIX.length).split(":")[0];

/** Every stored marker with a POST that may have reached the node. */
async function postedMarkers(): Promise<string[]> {
  const all = (await browser.storage.local.get(null)) ?? {};
  return Object.entries(all as Record<string, unknown>)
    .filter(
      ([k, v]) =>
        k.startsWith(KASSEAL_PENDING_PREFIX) &&
        (v as Partial<StoredKassealAttempt> | undefined)?.posted?.length,
    )
    .map(([k]) => k);
}

/**
 * The settle watch that outlives the swap screen, mounted once at the root
 * layout so it runs as the popup opens: every trade still held, by its
 * marker or by an Activity row showing Pending, is asked about on `/tx`
 * every `pollMs` (settlePendingKasseal, with its 10 and 30 minute bounds)
 * until it settles, whatever screen is up. The first sweep reads every
 * marker, and a marker written later, here or in another context, is read
 * on the sweep it wakes, so a pair blocked with no Pending row (its Activity
 * writes failed) is ended too. Idle while none is open; a record or marker
 * written here or in another context wakes it. Never builds, signs or
 * posts. Returns the stop.
 */
export function watchKassealSettlement(
  statusOf: KassealStatusOf = kassealTxStatusOf,
  pollMs: number = KASSEAL_POLL_MS,
): () => void {
  let on = true;
  let running = false;
  let again = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Markers with a POST, not settled yet: key -> network.
  const tracked = new Map<string, string>();
  // Every marker is read on the first sweep (again if that read failed);
  // a marker written since is read on the next one.
  let full = true;
  const touched = new Set<string>();
  const discover = async () => {
    if (full) {
      for (const k of await postedMarkers()) tracked.set(k, networkOfKey(k));
      full = false;
    }
    for (const k of [...touched]) {
      if ((await loadKassealAttempt(k))?.posted.length)
        tracked.set(k, networkOfKey(k));
      touched.delete(k);
    }
  };
  const sweep = async () => {
    timer = undefined;
    if (!on) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    let open = false;
    try {
      await discover();
      const pairs = new Map(tracked);
      for (const r of await getKassealActivity())
        if (r.state === "open") pairs.set(r.pairKey, r.network);
      for (const [key, network] of pairs) {
        const status = statusOf(network);
        if (!status) {
          tracked.delete(key);
          continue;
        }
        if (held.has(key)) {
          open = true;
          continue;
        }
        // An unreadable store or a failed row write may still hold it: ask again.
        const outcome = await settlePendingKasseal(key, status).catch(
          () => "open" as const,
        );
        if (outcome === "open") open = true;
        else tracked.delete(key);
      }
    } catch {
      open = true;
    }
    running = false;
    if (on && (open || again) && timer === undefined)
      timer = setTimeout(sweep, pollMs);
    again = false;
  };
  const wake = () => {
    if (timer === undefined) void sweep();
  };
  const offRows = subscribeKassealActivity(wake);
  const offMarkers = subscribeKassealMarkers((key) => {
    touched.add(key);
    wake();
  });
  void sweep();
  return () => {
    on = false;
    clearTimeout(timer);
    offRows();
    offMarkers();
  };
}

/**
 * One press of Confirm that survives the popup: continues the stored attempt
 * for `key` (same pinned coins) or starts one, persisting it before every
 * POST. A stored attempt for another trade on the pair refuses: continuing it
 * would report its late success as this trade, and a fresh build would fund
 * a second one.
 */
export async function submitPersistedKassealTrade(
  deps: KassealSubmissionDeps,
  key: string,
  intent: KassealIntent,
): Promise<string> {
  const stored = await loadKassealAttempt(key);
  if (
    stored?.intent &&
    !matchesKassealIntent(
      stored.intent,
      intent.side,
      intent.venue,
      intent.amount,
    )
  )
    throw new Error(KASSEAL_PENDING_COPY);
  const attempt = stored ?? { ...newKassealAttempt(), intent };
  try {
    const txid = await submitKassealTrade(
      { ...deps, persist: (a) => saveKassealAttempt(key, a) },
      attempt,
    );
    await clearKassealAttempt(key);
    return txid;
  } catch (e) {
    // Nothing posted: nothing stored. Posted: keep it until /tx says it
    // landed or every POST was dropped.
    if (
      attempt.posted.length === 0 ||
      (await settleKassealAttempt(attempt, deps.status)) !== "open"
    )
      await clearKassealAttempt(key);
    throw e;
  }
}
