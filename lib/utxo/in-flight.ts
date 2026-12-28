import { storage } from "wxt/storage";
import { exclusiveBy } from "@/lib/utxo/exclusive";

const KEY = "session:utxo-in-flight";

/** `unconfirmed`: sent, but the node had not answered. */
export type InFlightState = "submitted" | "unconfirmed";

/**
 * How long an input is kept out of the next combine when the node still lists
 * it. An accepted one waits only for the node's UTXO index to follow, a matter
 * of seconds: 2 minutes. An unanswered submit may never have reached the node:
 * 10 minutes. Neither is a safety limit, since the node rejects a second spend
 * of the same UTXO.
 */
export const IN_FLIGHT_TTL_MS: Record<InFlightState, number> = {
  submitted: 120_000,
  unconfirmed: 600_000,
};

/**
 * The most accepted inputs kept, the newest. Chrome's session storage holds 10
 * MiB, measured at 20,433 entries of this shape (512 bytes each), and a large
 * combine sends up to 320 inputs a second: 2 minutes of it do not fit. 8,000
 * are its last 100 transactions, 25 seconds at the least. Unanswered inputs are
 * never dropped for room.
 */
export const MAX_SUBMITTED_ENTRIES = 8_000;

/** One input of a combine this wallet sent. `address` is the account's own. */
export type InFlightEntry = {
  /** Its outpoint key. */
  key: string;
  networkId: string;
  address: string;
  at: number;
  state: InFlightState;
};

/** The inputs of a sent transaction could not be stored: a later combine may take them again. */
export class QuarantineError extends Error {
  constructor(cause: unknown) {
    super(`Could not store the UTXOs in use: ${String(cause)}`, { cause });
    this.name = "QuarantineError";
  }
}

/** What the node listed, by outpoint key, and when it was asked. */
export type NodeListing = { keys: ReadonlySet<string>; askedAt: number };

/**
 * Drops what is too old and, given a `listing`, what the node no longer lists.
 * An input stored after the node was asked stays: that answer can be older than
 * the input, so its absence says nothing.
 */
export function pruneInFlight(
  entries: readonly InFlightEntry[],
  { now, listing }: { now: number; listing?: NodeListing },
): InFlightEntry[] {
  return entries.filter(
    ({ at, key, state }) =>
      now - at < IN_FLIGHT_TTL_MS[state] &&
      (!listing || listing.keys.has(key) || at > listing.askedAt),
  );
}

function capSubmitted(entries: readonly InFlightEntry[]): InFlightEntry[] {
  let surplus =
    entries.filter(({ state }) => state === "submitted").length -
    MAX_SUBMITTED_ENTRIES;
  if (surplus <= 0) return [...entries];
  // the oldest go first
  return [...entries]
    .sort((a, b) => a.at - b.at)
    .filter(({ state }) => state !== "submitted" || surplus-- <= 0);
}

const readAll = async () => (await storage.getItem<InFlightEntry[]>(KEY)) ?? [];

const update = exclusiveBy("utxo-in-flight");

const isOf = (networkId: string, address: string) => (entry: InFlightEntry) =>
  entry.networkId === networkId && entry.address === address;

/** When the first of `address`'s inputs in flight stops being kept out. */
export async function nextInFlightExpiry(
  networkId: string,
  address: string,
  now = Date.now(),
): Promise<number | undefined> {
  const own = pruneInFlight(await readAll(), { now }).filter(
    isOf(networkId, address),
  );
  if (own.length === 0) return undefined;
  return own.reduce(
    (soonest, { at, state }) => Math.min(soonest, at + IN_FLIGHT_TTL_MS[state]),
    Infinity,
  );
}

/** Rejects with QuarantineError when they could not be stored. */
export function addInFlight(
  networkId: string,
  address: string,
  keys: readonly string[],
  state: InFlightState,
  now = Date.now(),
): Promise<void> {
  return update(async () => {
    const added = new Set(keys);
    const kept = pruneInFlight(await readAll(), { now }).filter(
      (entry) => !(isOf(networkId, address)(entry) && added.has(entry.key)),
    );
    await storage.setItem(
      KEY,
      capSubmitted([
        ...kept,
        ...[...added].map((key) => ({
          key,
          networkId,
          address,
          at: now,
          state,
        })),
      ]),
    );
  }).catch((error: unknown) => {
    throw new QuarantineError(error);
  });
}

/**
 * Forgets the inputs the node no longer lists for this account: their spend was
 * accepted. Returns the keys still in flight that `listing` has. One kept only
 * because it is newer than the listing is not among them: there is no UTXO in
 * that listing to keep out of a combine.
 */
export function settleInFlight(
  networkId: string,
  address: string,
  listing: NodeListing,
  now = Date.now(),
): Promise<string[]> {
  return update(async () => {
    const all = await readAll();
    const mine = isOf(networkId, address);
    const own = pruneInFlight(all.filter(mine), { now, listing });
    const others = pruneInFlight(
      all.filter((entry) => !mine(entry)),
      { now },
    );
    if (own.length + others.length !== all.length) {
      await storage.setItem(KEY, [...others, ...own]);
    }
    return own.map(({ key }) => key).filter((key) => listing.keys.has(key));
  });
}
