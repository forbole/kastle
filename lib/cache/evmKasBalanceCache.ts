import { storage } from "wxt/storage";
import { parseEther } from "viem";

// v2: up to 2.64.2 a failed read was cached as "0", so a 0 stored under the
// unversioned key may not be a balance.
const PREFIX = "local:cache:evmKasBalance:v2:";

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

/**
 * Cache for EVM KAS balance per chain, keyed by `networkId:evmAddress`.
 * Written by useEvmKasBalance (multi-chain hook); read (but never written)
 * by useEvmKasBalanceByAddress (single-chain hook).
 */
export const evmKasBalanceCache = {
  async load(key: string): Promise<void> {
    const val = await storage.getItem<EvmKasBalanceCacheEntry>(
      `${PREFIX}${key}`,
    );
    // A write that landed during the read is newer than what it returned.
    if (val != null) mirror.set(key, { ...val, ...mirror.get(key) });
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
    const entry = { ...mirror.get(key), [chainId]: balance };
    mirror.set(key, entry);
    await storage.setItem(`${PREFIX}${key}`, entry);
  },

  async clear(key: string): Promise<void> {
    mirror.delete(key);
    await storage.removeItem(`${PREFIX}${key}`);
  },
};
