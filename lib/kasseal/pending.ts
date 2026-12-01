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

/** Mobile's wording, as the confirm label and the refusal both show it. */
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
/** How long `/tx` may answer `unknown` for every POST before the pair is let go (mobile's bound). */
export const KASSEAL_UNSEEN_GIVE_UP_MS = 10 * 60_000;
/** The longest any attempt holds its pair, whatever `/tx` says (mobile's bound). */
export const KASSEAL_HOLD_MAX_MS = 30 * 60_000;

/**
 * landed / not-sent as settleKassealAttempt reads `/tx`; expired: the pair
 * is let go though the trade may still land (KASSEAL_UNSEEN_GIVE_UP_MS,
 * KASSEAL_HOLD_MAX_MS); open: still held.
 */
export type KassealPendingOutcome = "landed" | "not-sent" | "expired" | "open";

/**
 * Asks `/tx` about a stored attempt, as a reopened popup and the screen's
 * settle watcher do; clears it once it landed, cannot land, or held its pair
 * past the bounds, and marks its Activity record. Never builds, signs or
 * posts anything. A record from before `startedAt` existed is stamped now,
 * so its bounds start from the first look.
 */
export async function settlePendingKasseal(
  key: string,
  status: KassealSubmissionDeps["status"],
  now: () => number = Date.now,
): Promise<KassealPendingOutcome | undefined> {
  const attempt = await loadKassealAttempt(key);
  if (!attempt) return undefined;
  const reading = await readKassealAttempt(attempt, status);
  let outcome: KassealPendingOutcome = reading.outcome;
  if (outcome === "open") {
    if (attempt.startedAt === undefined) {
      await saveKassealAttempt(key, { ...attempt, startedAt: now() });
      return "open";
    }
    // Either side of `now`, so a clock that moved back cannot hold the pair.
    const age = Math.abs(now() - attempt.startedAt);
    const unseen = reading.answered && !reading.seen;
    if (
      age >= KASSEAL_HOLD_MAX_MS ||
      (unseen && age >= KASSEAL_UNSEEN_GIVE_UP_MS)
    )
      outcome = "expired";
  }
  if (outcome === "open") return outcome;
  await clearKassealAttempt(key);
  // The lock is what matters; a failed Activity write leaves the row open.
  if (attempt.posted.length > 0)
    await settleKassealActivity(key, outcome, reading.landed).catch(
      () => undefined,
    );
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

/**
 * The settle watch that outlives the swap screen: every attempt Activity
 * shows open is asked about on `/tx` every `pollMs` (settlePendingKasseal,
 * with its 10 and 30 minute bounds) until it settles, whatever screen is
 * up. Idle while none is open; a record written here or in another context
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
      const pairs = new Map<string, string>();
      for (const r of await getKassealActivity())
        if (r.state === "open") pairs.set(r.pairKey, r.network);
      for (const [key, network] of pairs) {
        const status = statusOf(network);
        if (!status) continue;
        if (held.has(key)) open = true;
        // An unreadable store may still hold the attempt: ask again.
        else if (
          (await settlePendingKasseal(key, status).catch(() => "open")) ===
          "open"
        )
          open = true;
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
