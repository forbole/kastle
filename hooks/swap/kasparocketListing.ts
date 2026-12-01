import { useMemo, useState } from "react";
import useSWR from "swr";
import {
  TOKEN_DECIMALS,
  type KaspaRocket,
  type TokenRecord,
} from "@kasparocket/sdk";
import { NetworkType } from "@/contexts/SettingsContext";
import { makeKaspaRocket } from "@/lib/kasparocket/client";
import { rocketConfigured } from "@/lib/kasparocket/config";

// A pool, once there, stays; a token without one rarely gains it this fast.
export const KASPAROCKET_POOL_TTL_MS = 10 * 60_000;
export const KASPAROCKET_PROBES_IN_FLIGHT = 5;
// The picker lists one page of the catalogue, never all of it: at most this
// many tokens are probed, so at most this many rows are added.
export const KASPAROCKET_CATALOGUE_LIMIT = 30;

type PoolEntry = { pool: string | null; at: number };

// Token id → its pool covenant, or null for a token with none. Module scope,
// so a remount or another key never asks again for a token already answered.
const pools = new Map<string, PoolEntry>();
// Token id → the probe asking for it, from when it is queued until it
// answers. A key change mid-flight waits on it rather than asking again.
const inFlight = new Map<string, Promise<void>>();

// Pool requests open now, across every caller: the catalogue, the listing
// and the one-token probe share KASPAROCKET_PROBES_IN_FLIGHT. A caller
// waiting for a slot holds none; a freed slot passes straight to the
// longest waiter, so the count never rises above the cap.
let probesOpen = 0;
const probeSlotWaiters: (() => void)[] = [];

function takeProbeSlot(): Promise<void> | undefined {
  if (probesOpen < KASPAROCKET_PROBES_IN_FLIGHT) {
    probesOpen++;
    return undefined;
  }
  return new Promise<void>((granted) => probeSlotWaiters.push(granted));
}

function freeProbeSlot() {
  const next = probeSlotWaiters.shift();
  if (next) next();
  else probesOpen--;
}

type CatalogueEntry = { tokens: readonly TokenRecord[]; at: number };

// The catalogue page, once per session: module scope like `pools`, asked
// again only past the TTL. A failed ask leaves the last page in place.
let catalogue: CatalogueEntry | undefined;
let catalogueInFlight: Promise<void> | undefined;

/** Forgets every probed pool and the catalogue page. Tests only. */
export function clearKaspaRocketPools() {
  pools.clear();
  inFlight.clear();
  catalogue = undefined;
  catalogueInFlight = undefined;
}

/**
 * Asks for the pool of each token not answered within the TTL and not
 * already being asked for, each request in one of the shared slots, and
 * waits on those already being asked for. A failed probe leaves its last
 * answer, if any, in place.
 */
async function probePools(client: KaspaRocket, tokenIds: readonly string[]) {
  const now = Date.now();
  const waits = tokenIds.flatMap((id) => {
    const probe = inFlight.get(id);
    return probe ? [probe] : [];
  });
  const queue = tokenIds.filter((id) => {
    if (inFlight.has(id)) return false;
    const known = pools.get(id);
    return !known || now - known.at >= KASPAROCKET_POOL_TTL_MS;
  });
  const answered = new Map<string, () => void>();
  for (const id of queue) {
    inFlight.set(id, new Promise<void>((done) => answered.set(id, done)));
  }
  const worker = async () => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      // Waits holding no slot; holds one only for its own request.
      await takeProbeSlot();
      try {
        // GET <proxy>/api/covenants/by-token/<id>
        const record = await client.catalogue.poolCovenant(id);
        pools.set(id, {
          pool: record?.lp_amm_covenant_id || null,
          at: Date.now(),
        });
      } catch {
        // Unknown stays unknown; the last answer, if any, stands.
      } finally {
        freeProbeSlot();
        inFlight.delete(id);
        answered.get(id)?.();
      }
    }
  };
  await Promise.all([
    ...Array.from(
      { length: Math.min(KASPAROCKET_PROBES_IN_FLIGHT, queue.length) },
      worker,
    ),
    ...waits,
  ]);
}

const rocketOn = (networkId: string | undefined, enabled: boolean) =>
  enabled && rocketConfigured() && networkId === NetworkType.Mainnet;

/** The listing's SWR key: none (so no probe) while off, unconfigured or off mainnet. */
export function kaspaRocketListingKey(
  networkId: string | undefined,
  enabled: boolean,
  ids: readonly string[],
) {
  return rocketOn(networkId, enabled)
    ? (["kasparocketPools", ids.join(",")] as const)
    : null;
}

/**
 * Probes `ids` and answers each one known: its pool, or null for none.
 * Throws while `selectedId` has no answer, so SWR retries the one the screen
 * waits for.
 */
export async function probeKaspaRocketListing(
  client: KaspaRocket,
  ids: readonly string[],
  selectedId: string | undefined,
): Promise<ReadonlyMap<string, string | null>> {
  await probePools(client, ids);
  if (selectedId && !pools.has(selectedId)) {
    throw new Error("KaspaRocket pool probe failed");
  }
  return new Map(
    ids.flatMap((id) => {
      const known = pools.get(id);
      return known ? [[id, known.pool] as const] : [];
    }),
  );
}

/** Tokens with a pool; undefined until `selectedId` has an answer. */
export function kaspaRocketRoutable(
  probed: ReadonlyMap<string, string | null> | undefined,
  selectedId: string | undefined,
): ReadonlySet<string> | undefined {
  if (!probed || (selectedId && !probed.has(selectedId))) return undefined;
  return new Set(
    Array.from(probed).flatMap(([id, pool]) => (pool ? [id] : [])),
  );
}

/**
 * `L1Listings.kasparocket`: token ids KaspaRocket has a pool for, among
 * `heldIds` and `selectedId`. Only those are probed, never the whole
 * catalogue. Undefined while off, off mainnet, or until `selectedId` has an
 * answer: KaspaRocket then does not route the pair, and "no route" is not
 * claimed for it. A build with no proxy token is off: no probe, no retry.
 */
export function useKaspaRocketListing(
  networkId: string | undefined,
  enabled: boolean,
  heldIds: readonly string[],
  selectedId: string | undefined,
): ReadonlySet<string> | undefined {
  const [client] = useState(() => makeKaspaRocket());
  const ids = useMemo(
    () =>
      Array.from(
        new Set(selectedId ? [...heldIds, selectedId] : heldIds),
      ).sort(),
    [heldIds, selectedId],
  );
  const { data } = useSWR(
    kaspaRocketListingKey(networkId, enabled, ids),
    () => probeKaspaRocketListing(client, ids, selectedId),
    { refreshInterval: KASPAROCKET_POOL_TTL_MS, revalidateOnFocus: false },
  );
  return useMemo(
    () => kaspaRocketRoutable(data, selectedId),
    [data, selectedId],
  );
}

/** A catalogue token KaspaRocket has a pool for: what its picker row shows. */
export type KaspaRocketListed = {
  /** The token's covenant id, as KaspaRocket and the KCC-20 rows key it. */
  tokenId: string;
  ticker: string;
  image?: string;
  /** Every KaspaRocket token has the protocol's scale; no per-token field. */
  decimals: number;
};

const isListable = (t: TokenRecord | null | undefined): t is TokenRecord =>
  typeof t?.token_id === "string" &&
  t.token_id !== "" &&
  typeof t.ticker === "string" &&
  t.ticker.trim() !== "";

/**
 * The catalogue page, from the cache within the TTL, else asked for once
 * (callers meanwhile wait on the same request). Undefined only if it has
 * never answered: a failure keeps the last page and never throws.
 */
async function cataloguePage(
  client: KaspaRocket,
): Promise<readonly TokenRecord[] | undefined> {
  if (catalogue && Date.now() - catalogue.at < KASPAROCKET_POOL_TTL_MS) {
    return catalogue.tokens;
  }
  // GET <proxy>/api/tokens: the whole catalogue (the route ignores paging),
  // cut here to one page.
  catalogueInFlight ??= client.catalogue
    .tokens()
    .then((list) => {
      if (!Array.isArray(list)) return;
      catalogue = {
        tokens: list.filter(isListable).slice(0, KASPAROCKET_CATALOGUE_LIMIT),
        at: Date.now(),
      };
    })
    .catch(() => {
      // Unknown stays unknown; the last page, if any, stands.
    })
    .finally(() => {
      catalogueInFlight = undefined;
    });
  await catalogueInFlight;
  return catalogue?.tokens;
}

/** The catalogue's SWR key: none (so no request) while off, unconfigured or off mainnet. */
export function kaspaRocketCatalogueKey(
  networkId: string | undefined,
  enabled: boolean,
) {
  return rocketOn(networkId, enabled) ? "kasparocketCatalogue" : null;
}

/**
 * The catalogue page's tokens that have a pool, probed through the same
 * table and in-flight limit as the listing. Undefined while the catalogue
 * has never answered; a token whose probe fails is left out. Never throws.
 */
export async function probeKaspaRocketCatalogue(
  client: KaspaRocket,
): Promise<readonly KaspaRocketListed[] | undefined> {
  const tokens = await cataloguePage(client);
  if (!tokens) return undefined;
  await probePools(
    client,
    tokens.map((t) => t.token_id),
  );
  return tokens.flatMap((t) =>
    pools.get(t.token_id)?.pool
      ? [
          {
            tokenId: t.token_id,
            ticker: t.ticker!,
            image:
              typeof t.image_url === "string" && t.image_url
                ? t.image_url
                : undefined,
            decimals: TOKEN_DECIMALS,
          },
        ]
      : [],
  );
}

/**
 * The catalogue tokens KaspaRocket has a pool for, for the Swap picker's
 * rows only: routing still reads useKaspaRocketListing. Undefined while off,
 * off mainnet, unconfigured, or until the catalogue first answers, so the
 * picker is then what the held tokens alone make it.
 */
export function useKaspaRocketCatalogue(
  networkId: string | undefined,
  enabled: boolean,
): readonly KaspaRocketListed[] | undefined {
  const [client] = useState(() => makeKaspaRocket());
  const { data } = useSWR(
    kaspaRocketCatalogueKey(networkId, enabled),
    () => probeKaspaRocketCatalogue(client),
    { refreshInterval: KASPAROCKET_POOL_TTL_MS, revalidateOnFocus: false },
  );
  return data;
}

/**
 * The pool covenant of one token, from the same probe and table as
 * useKaspaRocketListing: null when it has none, undefined while unknown.
 */
export function useKaspaRocketPool(
  client: KaspaRocket,
  enabled: boolean,
  tokenId: string | undefined,
) {
  const { data, error, isLoading } = useSWR(
    enabled && rocketConfigured() && tokenId
      ? ["kasparocketPool", tokenId]
      : null,
    async () => {
      await probePools(client, [tokenId!]);
      const known = pools.get(tokenId!);
      if (!known) throw new Error("KaspaRocket pool probe failed");
      return known.pool;
    },
    { refreshInterval: KASPAROCKET_POOL_TTL_MS, revalidateOnFocus: false },
  );
  return {
    pool: data,
    error: data === undefined ? error : undefined,
    isLoading,
  };
}
