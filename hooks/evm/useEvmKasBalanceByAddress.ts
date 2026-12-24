import { ALL_SUPPORTED_EVM_L2_CHAINS } from "@/lib/layer2";
import { http, createPublicClient, numberToHex, formatUnits } from "viem";
import useSWR from "swr";
import { useEffect, useState } from "react";
import { useSettings } from "@/hooks/useSettings";
import { evmKasBalanceCache } from "@/lib/cache/evmKasBalanceCache";

const REFRESH_MS = 10_000;

/** One chain's balance, on either network. `data` is undefined while unknown. */
export default function useEvmKasBalanceByAddress(
  address: `0x${string}` | undefined,
  chainId: `0x${string}`,
  decimals = 18,
) {
  const [settings] = useSettings();
  const [cacheReady, setCacheReady] = useState(false);

  // This hook reads the same multi-chain cache entry written by useEvmKasBalances
  // but never writes it.
  const cacheKey = address
    ? `${settings?.networkId ?? "mainnet"}:${address}`
    : null;

  useEffect(() => {
    if (!cacheKey) return;
    evmKasBalanceCache.load(cacheKey).then(() => setCacheReady(true));
  }, [cacheKey]);

  const fallbackData =
    cacheReady && cacheKey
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
    return {
      rawBalance,
      balance: formatUnits(rawBalance, decimals),
    };
  };

  return useSWR(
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
}
