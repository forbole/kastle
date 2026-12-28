import {
  ALL_SUPPORTED_EVM_L2_CHAINS,
  MAINNET_SUPPORTED_EVM_L2_CHAINS,
} from "@/lib/layer2";
import {
  http,
  createPublicClient,
  numberToHex,
  formatEther,
  formatUnits,
} from "viem";
import useSWR from "swr";
import { useEffect, useState } from "react";
import { evmKasBalanceCache } from "@/lib/cache/evmKasBalanceCache";

const REFRESH_MS = 10_000;

/**
 * One chain's balance, on either network. `data` is undefined while unknown, and
 * may be the last known balance: `isFresh` is true only while it is what the
 * chain answered to the latest read, never for a cached one or after a failure.
 */
export default function useEvmKasBalanceByAddress(
  address: `0x${string}` | undefined,
  chainId: `0x${string}`,
  decimals = 18,
) {
  const [loadedKey, setLoadedKey] = useState<string>();

  // This hook shares its cache entries with useEvmKasBalances, whose consumers
  // sum every chain of an entry. So the entry is the chain's own network's, not
  // the selected one's: INS reads Igra mainnet on testnet too.
  const network = MAINNET_SUPPORTED_EVM_L2_CHAINS.some(
    (c) => numberToHex(c.id) === chainId,
  )
    ? "mainnet"
    : "testnet-10";
  const cacheKey = address ? `${network}:${address}` : null;

  useEffect(() => {
    if (!cacheKey) return;
    // A load that lands after the key changed must not replace the new key's.
    let stale = false;
    evmKasBalanceCache.load(cacheKey).then(() => {
      if (!stale) setLoadedKey(cacheKey);
    });
    return () => {
      stale = true;
    };
  }, [cacheKey]);

  const fallbackData =
    cacheKey && loadedKey === cacheKey
      ? evmKasBalanceCache.read(cacheKey)?.[chainId]
      : undefined;

  const fetcher = async (address: `0x${string}`) => {
    const chain = ALL_SUPPORTED_EVM_L2_CHAINS.find(
      (c) => numberToHex(c.id) === chainId,
    );
    if (!chain) {
      throw new Error(`Unsupported chain ID: ${chainId}`);
    }

    const client = createPublicClient({
      chain,
      transport: http(),
    });

    const rawBalance = await client.getBalance({
      address,
    });
    // Not awaited: the balance does not wait for storage, nor fail with it.
    evmKasBalanceCache
      .write(`${network}:${address}`, chainId, formatEther(rawBalance))
      .catch((error) =>
        console.error(`Error caching balance for chain ${chainId}:`, error),
      );
    return {
      rawBalance,
      balance: formatUnits(rawBalance, decimals),
    };
  };

  const swr = useSWR(
    address ? `kasBalance:${chainId}-${address}` : null,
    address ? () => fetcher(address) : null,
    {
      fallbackData,
      // The previous data is another address's (or chain's) balance.
      keepPreviousData: false,
      refreshInterval: REFRESH_MS,
      // SWR stops the refresh interval on an error and backs off for up to
      // 30 min: an RPC that is back would still read as unknown.
      onErrorRetry: (_error, _key, _config, revalidate, opts) => {
        setTimeout(() => revalidate(opts), REFRESH_MS);
      },
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
    },
  );

  return {
    ...swr,
    // To SWR, fallbackData is not loaded data: isLoading stays true under it
    // until the first read settles. A failed read leaves its error until one
    // succeeds.
    isFresh: swr.data !== undefined && !swr.isLoading && !swr.error,
  };
}
