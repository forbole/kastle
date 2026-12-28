import { storage } from "wxt/storage";
import { numberToHex, parseEther } from "viem";
import { ALL_SUPPORTED_EVM_L2_CHAINS } from "@/lib/layer2";

// v2: up to 2.64.2 a failed read was cached as "0", so a 0 stored under the
// unversioned key may not be a balance.
const PREFIX = "local:cache:evmKasBalance:v2:";

const CHAIN_IDS = ALL_SUPPORTED_EVM_L2_CHAINS.map(({ id }) => numberToHex(id));

/** One storage key per chain, so pages saving different chains cannot clobber each other. */
const storageKey = (key: string, chainId: string) =>
  `${PREFIX}${key}:${chainId}` as const;

export type EvmKasBalance = { rawBalance: bigint; balance: string };

/** By chainId. A chain whose balance is unknown is absent, never 0. */
export type EvmKasBalances = Record<string, EvmKasBalance>;

/**
 * Serialisable subset — rawBalance (bigint) is intentionally omitted because
 * bigints are not JSON-serialisable. `balance` is a formatEther string, so
 * read() restores rawBalance from it exactly.
 */
type EvmKasBalanceCacheEntry = Record<string, string>; // chainId → balance string

/** In-memory mirror — enables synchronous read() for SWR fallbackData */
const mirror = new Map<string, EvmKasBalanceCacheEntry>();

/** This page's writes so far, by storage key: tells load() what was written while it read. */
const writes = new Map<string, number>();

/**
 * Cache for EVM KAS balance per chain, keyed by `networkId:evmAddress`.
 * Read and written by useEvmKasBalance (multi-chain hook) and
 * useEvmKasBalanceByAddress (single-chain hook). `networkId` is the network the
 * chains belong to: consumers sum all the chains of an entry.
 */
export const evmKasBalanceCache = {
  async load(key: string): Promise<void> {
    const keys = CHAIN_IDS.map((chainId) => storageKey(key, chainId));
    const before = keys.map((k) => writes.get(k));
    const items = await storage.getItems(keys);
    const loaded = CHAIN_IDS.flatMap((chainId, i) =>
      // This page's write during the read is newer than what it returned. Any
      // other stored balance may be another page's, newer than the mirror's.
      items[i].value != null && writes.get(keys[i]) === before[i]
        ? [[chainId, items[i].value as string]]
        : [],
    );
    if (loaded.length > 0)
      mirror.set(key, { ...mirror.get(key), ...Object.fromEntries(loaded) });
  },

  read(key: string): EvmKasBalances | undefined {
    const entry = mirror.get(key);
    return (
      entry &&
      Object.fromEntries(
        Object.entries(entry).map(([chainId, balance]) => [
          chainId,
          { rawBalance: parseEther(balance), balance },
        ]),
      )
    );
  },

  /** Stores one chain's balance as read from its RPC; other chains keep theirs. */
  async write(key: string, chainId: string, balance: string): Promise<void> {
    const k = storageKey(key, chainId);
    writes.set(k, (writes.get(k) ?? 0) + 1);
    mirror.set(key, { ...mirror.get(key), [chainId]: balance });
    await storage.setItem(k, balance);
  },

  async clear(key: string): Promise<void> {
    mirror.delete(key);
    await storage.removeItems(CHAIN_IDS.map((id) => storageKey(key, id)));
  },
};
