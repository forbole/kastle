import { storage } from "wxt/storage";

const KEY = "session:utxo-in-flight";

/**
 * How long an input is kept out of the next combine when the node still lists
 * it. It bounds an unanswered submit that never reached the node; it is not a
 * safety limit, since the node rejects a second spend of the same UTXO.
 */
export const IN_FLIGHT_TTL_MS = 600_000;

/** One input of a combine this wallet sent. `address` is the account's own. */
export type InFlightEntry = {
  /** Its outpoint key. */
  key: string;
  networkId: string;
  address: string;
  at: number;
  state: "submitted" | "unconfirmed";
};

/** Drops what is too old and, given `listed`, what the node no longer lists. */
export function pruneInFlight(
  entries: readonly InFlightEntry[],
  { now, listed }: { now: number; listed?: ReadonlySet<string> },
): InFlightEntry[] {
  return entries.filter(
    ({ at, key }) =>
      now - at < IN_FLIGHT_TTL_MS && (!listed || listed.has(key)),
  );
}

const readAll = async () => (await storage.getItem<InFlightEntry[]>(KEY)) ?? [];

// read, change, write: one at a time, or two callers lose each other's entries
let queue: Promise<unknown> = Promise.resolve();
function update<T>(change: () => Promise<T>): Promise<T> {
  const run = queue.then(change);
  queue = run.catch(() => undefined);
  return run;
}

const isOf = (networkId: string, address: string) => (entry: InFlightEntry) =>
  entry.networkId === networkId && entry.address === address;

/** Outpoint keys of `address`'s inputs still in flight. */
export async function readInFlight(
  networkId: string,
  address: string,
  now = Date.now(),
): Promise<string[]> {
  return pruneInFlight(await readAll(), { now })
    .filter(isOf(networkId, address))
    .map(({ key }) => key);
}

export function addInFlight(
  networkId: string,
  address: string,
  keys: readonly string[],
  state: InFlightEntry["state"],
  now = Date.now(),
): Promise<void> {
  return update(async () => {
    const added = new Set(keys);
    const kept = pruneInFlight(await readAll(), { now }).filter(
      (entry) => !(isOf(networkId, address)(entry) && added.has(entry.key)),
    );
    await storage.setItem(KEY, [
      ...kept,
      ...[...added].map((key) => ({ key, networkId, address, at: now, state })),
    ]);
  });
}

/**
 * Forgets the inputs the node no longer lists for this account: their spend was
 * accepted. Returns the keys still in flight.
 */
export function settleInFlight(
  networkId: string,
  address: string,
  listed: ReadonlySet<string>,
  now = Date.now(),
): Promise<string[]> {
  return update(async () => {
    const all = await readAll();
    const mine = isOf(networkId, address);
    const own = pruneInFlight(all.filter(mine), { now, listed });
    const others = pruneInFlight(
      all.filter((entry) => !mine(entry)),
      { now },
    );
    if (own.length + others.length !== all.length) {
      await storage.setItem(KEY, [...others, ...own]);
    }
    return own.map(({ key }) => key);
  });
}
