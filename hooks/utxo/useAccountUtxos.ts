import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import useRpcClientStateful from "@/hooks/useRpcClientStateful";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import { outpointKey, readUtxoEntries } from "@/lib/consolidate";
import type { OptimizeRunLog } from "@/lib/optimize-logs";
import { settleInFlight } from "@/lib/utxo/in-flight";
import { type AccountUtxo, toAccountUtxos } from "@/lib/utxo/rows";
import type { IUtxoEntry, RpcClient } from "@/wasm/core/kaspa";

// The balance moves a moment before the node's UTXO index does.
export const BALANCE_SETTLE_MS = 1_500;
// While a UTXO is pending or maturing: one message, to see it become available.
const DAA_TICK_MS = 10_000;
// One getDaaScoreTimestampEstimate answers this many scores in under a second.
const DATE_BATCH = 2_000;

type NodeRead = {
  entries: IUtxoEntry[];
  // undefined when the node did not answer: maturity cannot be told
  virtualDaaScore?: bigint;
  // outpoint keys of combines already sent that the node still lists
  inUse: string[];
};

export type FreshUtxos = NodeRead & {
  rows: AccountUtxo[];
  unsupportedCount: number;
};

/**
 * Every UTXO the account can sign for, on all its addresses. `paused` stops
 * every node read of its own: a running combine shares the node's rate limit.
 */
export function useAccountUtxos({
  paused = false,
}: { paused?: boolean } = {}): {
  /** undefined until the first read answers. */
  rows?: AccountUtxo[];
  unsupportedCount: number;
  entries?: IUtxoEntry[];
  virtualDaaScore?: bigint;
  /** When the UTXO was created; undefined while not known. */
  dateOf: (daa: bigint) => number | undefined;
  inUse: string[];
  /** Why there are no rows. A failed refresh keeps the rows and sets none. */
  error: unknown;
  isLoading: boolean;
  /** The addresses read: the account's own is always one of them. */
  addresses: string[];
  /** Tries the first read again. */
  reload: () => void;
  /** Reads the node now. Rejects when it does not answer: never a cached list. */
  readFresh: (log?: OptimizeRunLog) => Promise<FreshUtxos>;
} {
  const { account, addresses: watched, kaspaBalances } = useWalletManager();
  const { rpcClient, networkId, isConnected } = useRpcClientStateful();
  const address = account?.address;
  // the watched list follows an account switch a render later: until it does,
  // the account's own address is the only one known to be its own
  const addressKey = !address
    ? ""
    : watched.includes(address)
      ? watched.join(",")
      : address;
  const addresses = useMemo(
    () => (addressKey ? addressKey.split(",") : []),
    [addressKey],
  );

  const isPaused = useRef(paused);
  isPaused.current = paused;

  const read = async (): Promise<NodeRead> => {
    if (!isConnected || !rpcClient || !networkId || !address) {
      throw new Error("The wallet is not connected to a node");
    }
    const [{ entries }, virtualDaaScore] = await Promise.all([
      rpcClient.getUtxosByAddresses(addresses),
      readDaaScore(rpcClient),
    ]);
    if (!Array.isArray(entries)) {
      throw new Error("The node answered without a UTXO list");
    }
    const listed = new Set(entries.map((e) => outpointKey(e.outpoint)));
    const inUse = await settleInFlight(networkId, address, listed).catch(
      () => [],
    );
    return { entries, virtualDaaScore, inUse };
  };

  const key =
    isConnected && rpcClient && networkId && addressKey
      ? ["accountUtxos", networkId, addressKey]
      : null;
  const { mutate: mutateKey } = useSWRConfig();
  const { data, error, isValidating, mutate } = useSWR(key, read, {
    dedupingInterval: 5_000,
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    shouldRetryOnError: false,
    isPaused: () => isPaused.current,
    // each read is a new list: comparing thousands of UTXOs says nothing more
    compare: Object.is,
  });

  // SWR skips the first read of a key it meets while paused (another account
  // picked during a review) and never makes up for it.
  const wasPaused = useRef(paused);
  useEffect(() => {
    if (wasPaused.current && !paused && !data) void mutate();
    wasPaused.current = paused;
  }, [paused]);

  const [tick, setTick] = useState<{ of: NodeRead; daa: bigint }>();
  const virtualDaaScore =
    tick && tick.of === data ? tick.daa : data?.virtualDaaScore;

  const listed = useMemo(
    () =>
      data && networkId
        ? toAccountUtxos(data.entries, {
            accountAddresses: addresses,
            networkId,
            virtualDaaScore,
            inUse: data.inUse,
          })
        : undefined,
    [data, networkId, addresses, virtualDaaScore],
  );
  const rows = listed?.rows;

  const isWaiting = !!rows?.some(
    ({ status }) => status === "pending" || status === "maturing",
  );
  useEffect(() => {
    if (paused || !isWaiting || !rpcClient || !data) return;
    let isStale = false;
    const timer = setInterval(async () => {
      const daa = await readDaaScore(rpcClient);
      if (!isStale && daa !== undefined) setTick({ of: data, daa });
    }, DAA_TICK_MS);
    return () => {
      isStale = true;
      clearInterval(timer);
    };
  }, [paused, isWaiting, rpcClient, data]);

  // A balance change means the list changed too. The first balance seen is the
  // one the first read already saw.
  const balance = address ? kaspaBalances[address] : undefined;
  const seen = useRef<{ address?: string; balance?: number }>({});
  useEffect(() => {
    if (
      seen.current.address !== address ||
      seen.current.balance === undefined
    ) {
      seen.current = { address, balance };
      return;
    }
    if (paused || seen.current.balance === balance) return;
    const timer = setTimeout(() => {
      seen.current = { address, balance };
      void mutate();
    }, BALANCE_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [address, balance, paused]);

  const [dates, setDates] = useState<ReadonlyMap<string, number>>(new Map());
  useEffect(() => {
    if (paused || !rows || !rpcClient || !networkId) return;
    const missing = [...new Set(rows.map(({ daa }) => daa))].filter(
      (daa) => !dates.has(`${networkId}:${daa}`),
    );
    if (missing.length === 0) return;
    let isStale = false;
    void (async () => {
      for (let i = 0; i < missing.length && !isStale; i += DATE_BATCH) {
        const daaScores = missing.slice(i, i + DATE_BATCH);
        const { timestamps } = await rpcClient.getDaaScoreTimestampEstimate({
          daaScores,
        });
        if (isStale) return;
        setDates((known) => {
          const next = new Map(known);
          daaScores.forEach((daa, j) =>
            next.set(`${networkId}:${daa}`, Number(timestamps[j])),
          );
          return next;
        });
      }
    })().catch(() => {
      // no dates: the rows show "–" and still sort by their DAA score
    });
    return () => {
      isStale = true;
    };
    // one attempt per list, so not `dates`: a batch landing must not restart it
  }, [data, paused, rpcClient, networkId]);
  const dateOf = useCallback(
    (daa: bigint) => dates.get(`${networkId}:${daa}`),
    [dates, networkId],
  );

  const readFresh = async (log: OptimizeRunLog = {}): Promise<FreshUtxos> => {
    let fresh: NodeRead | undefined;
    // SWR's own revalidation would hand back the cached list when it fails
    await readUtxoEntries(
      async () => {
        log.utxoQuery = "threw";
        try {
          fresh = await read();
        } catch {
          return undefined;
        }
        log.utxoQuery = "ok";
        return fresh.entries;
      },
      async () => {
        log.utxoFallback = "threw";
        fresh = await read();
        log.utxoFallback = "ok";
        return fresh.entries;
      },
    );
    // this read's own key: the bound mutate writes to the current one, which
    // is another account's after a switch
    await mutateKey(key, fresh, { revalidate: false });
    return {
      ...fresh!,
      ...toAccountUtxos(fresh!.entries, {
        accountAddresses: addresses,
        networkId: networkId!,
        virtualDaaScore: fresh!.virtualDaaScore,
        inUse: fresh!.inUse,
      }),
    };
  };

  return {
    rows,
    unsupportedCount: listed?.unsupportedCount ?? 0,
    entries: data?.entries,
    virtualDaaScore,
    dateOf,
    inUse: data?.inUse ?? NONE,
    error: data ? undefined : error,
    isLoading: !data && (isValidating || !error),
    addresses,
    reload: () => void mutate(),
    readFresh,
  };
}

const NONE: string[] = [];

async function readDaaScore(
  rpcClient: Pick<RpcClient, "getBlockDagInfo">,
): Promise<bigint | undefined> {
  try {
    return BigInt((await rpcClient.getBlockDagInfo()).virtualDaaScore);
  } catch (error) {
    console.warn("getBlockDagInfo failed; UTXO maturity unchecked", error);
    return undefined;
  }
}
