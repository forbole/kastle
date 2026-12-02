// Kasseal trades whose POST may have reached the node. Mobile keeps the
// attempt in memory; a popup dies on blur, and with it the pinned coins that
// stop a retry from funding a second trade. So each open attempt lives in
// browser.storage.local, written before its first POST (trade.ts persist)
// and cleared once the trade is known to have landed or to never land.
import {
  decodeKassealAttempt,
  encodeKassealAttempt,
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

export const saveKassealAttempt = (key: string, attempt: KassealAttempt) =>
  browser.storage.local.set({ [key]: encodeKassealAttempt(attempt) });

export const clearKassealAttempt = (key: string) =>
  browser.storage.local.remove(key);

/** How often an open attempt asks `/tx` again while the screen is up. */
export const KASSEAL_POLL_MS = 3_000;
/**
 * How long `/tx` may answer `unknown` for every POST still alive before the
 * trade ends as not sent (mobile's bound). Kasseal's indexer records every
 * accepted transaction, wherever it was sent, and `/tx` reports one in the
 * mempool as `submitted`: ten minutes of 404s mean no node holds it.
 */
export const KASSEAL_UNSEEN_GIVE_UP_MS = 10 * 60_000;
/** The longest any attempt holds its pair, whatever `/tx` says (mobile's bound). */
export const KASSEAL_HOLD_MAX_MS = 30 * 60_000;
/** One `/tx` read during a settle; past it the read counts as unanswered. */
export const KASSEAL_STATUS_TIMEOUT_MS = 10_000;

/**
 * landed: `/tx` accepted a POST. not-sent: none can land: every POST dead,
 * or none of them seen alive by `/tx` for KASSEAL_UNSEEN_GIVE_UP_MS.
 * expired: the pair is let go past KASSEAL_HOLD_MAX_MS though the trade may
 * still land. open: still held.
 */
export type KassealPendingOutcome = "landed" | "not-sent" | "expired" | "open";

/** `status` bounded: a read that never answers is unanswered, never a hang. */
const boundedStatus =
  (status: KassealSubmissionDeps["status"], ms: number) =>
  (txid: string): ReturnType<KassealSubmissionDeps["status"]> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    return Promise.race([
      status(txid),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("/tx read timed out")), ms);
      }),
    ]).finally(() => clearTimeout(timer));
  };

/**
 * The attempt an open Activity row of `key` stands for when its marker is
 * gone: a popup that closed between clearing the marker and settling the row
 * left a row Pending on a free pair. Its txids are what it posted.
 */
async function orphanedAttempt(
  key: string,
): Promise<KassealAttempt | undefined> {
  const rows = (await getKassealActivity()).filter(
    (r) => r.pairKey === key && r.state === "open",
  );
  if (rows.length === 0) return undefined;
  return {
    posted: [...new Set(rows.flatMap((r) => r.txids))],
    startedAt: Math.min(...rows.map((r) => r.startedAt)),
  };
}

/**
 * Asks `/tx` about the trade `key` holds, as a reopened popup, the root
 * layout's settle watch and the swap screen do, and ends it once it landed,
 * cannot land, or held its pair past the bounds. The lock and the Activity
 * row move together: the row is settled first and the marker cleared after,
 * so a pair is never free while its row says Pending; a row left Pending
 * with no marker (orphanedAttempt) is read the same way and, while it may
 * still land, gets its marker back. A failed row write throws with the
 * marker kept, for the next look to retry. Never builds, signs or posts. A
 * record from before `startedAt` existed is stamped now, so its bounds start
 * from the first look.
 */
export async function settlePendingKasseal(
  key: string,
  status: KassealSubmissionDeps["status"],
  now: () => number = Date.now,
  readMs: number = KASSEAL_STATUS_TIMEOUT_MS,
): Promise<KassealPendingOutcome | undefined> {
  const stored = await loadKassealAttempt(key);
  const attempt = stored ?? (await orphanedAttempt(key));
  if (!attempt) return undefined;
  const reading = await readKassealAttempt(
    attempt,
    boundedStatus(status, readMs),
  );
  let outcome: KassealPendingOutcome = reading.outcome;
  if (outcome === "open") {
    if (attempt.startedAt === undefined) {
      await saveKassealAttempt(key, { ...attempt, startedAt: now() });
      return "open";
    }
    // Either side of `now`, so a clock that moved back cannot hold the pair.
    const age = Math.abs(now() - attempt.startedAt);
    const unseen = reading.answered && !reading.seen;
    if (unseen && age >= KASSEAL_UNSEEN_GIVE_UP_MS) outcome = "not-sent";
    else if (age >= KASSEAL_HOLD_MAX_MS) outcome = "expired";
  }
  if (outcome === "open") {
    // A Pending row whose marker went: block the pair again while it may land.
    if (!stored) await saveKassealAttempt(key, attempt);
    return outcome;
  }
  if (attempt.posted.length > 0)
    await settleKassealActivity(key, outcome, reading.landed);
  if (stored) await clearKassealAttempt(key);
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
  return net ? (txid) => fetchTxStatus(kassealBaseUrl(net), txid) : undefined;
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
 * until it settles, whatever screen is up. The first sweep reads the
 * markers themselves, so a pair left blocked with no Pending row is ended
 * too. Idle while none is open; a record written here or in another context
 * wakes it. Never builds, signs or posts. Returns the stop.
 */
export function watchKassealSettlement(
  statusOf: KassealStatusOf = kassealTxStatusOf,
  pollMs: number = KASSEAL_POLL_MS,
): () => void {
  let on = true;
  let running = false;
  let again = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Markers found on open and not settled yet: key -> network.
  const markers: Promise<Map<string, string>> = postedMarkers().then(
    (keys) => new Map(keys.map((k) => [k, networkOfKey(k)])),
    () => new Map(),
  );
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
      const tracked = await markers;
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
  const off = subscribeKassealActivity(() => {
    if (timer === undefined) void sweep();
  });
  void sweep();
  return () => {
    on = false;
    clearTimeout(timer);
    off();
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
