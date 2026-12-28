import {
  http,
  createPublicClient,
  numberToHex,
  Hex,
  formatEther,
  Address,
} from "viem";
import useEvmAddress from "./useEvmAddress";
import useSWR, { useSWRConfig } from "swr";
import { useEffect, useState } from "react";
import {
  MAINNET_SUPPORTED_EVM_L2_CHAINS,
  TESTNET_SUPPORTED_EVM_L2_CHAINS,
} from "@/lib/layer2";
import { useSettings } from "../useSettings";
import {
  evmKasBalanceCache,
  type EvmKasBalances,
} from "@/lib/cache/evmKasBalanceCache";

export default function useEvmKasBalance(chainId?: Hex) {
  const balancesResult = useEvmKasBalances();

  if (!balancesResult.data || !chainId) {
    return {
      data: undefined,
      error: balancesResult.error,
      isLoading: balancesResult.isLoading,
      isValidating: balancesResult.isValidating,
      mutate: balancesResult.mutate,
    };
  }

  const balanceData = balancesResult.data[chainId];

  return {
    data: balanceData,
    error: balancesResult.error,
    isLoading: balancesResult.isLoading,
    isValidating: balancesResult.isValidating,
    mutate: balancesResult.mutate,
  };
}

export function useEvmKasBalancesByAddress(evmAddress?: Address) {
  const [settings] = useSettings();
  // Only to render again once an address's cache has loaded.
  const [, setLoadedKey] = useState<string>();

  const chains =
    settings?.networkId === "mainnet"
      ? MAINNET_SUPPORTED_EVM_L2_CHAINS
      : TESTNET_SUPPORTED_EVM_L2_CHAINS;

  const cacheKey = evmAddress
    ? `${settings?.networkId ?? "mainnet"}:${evmAddress}`
    : null;

  useEffect(() => {
    if (!cacheKey) return;
    evmKasBalanceCache.load(cacheKey).then(() => setLoadedKey(cacheKey));
  }, [cacheKey]);

  const fallbackData = cacheKey ? evmKasBalanceCache.read(cacheKey) : undefined;

  const { mutate } = useSWRConfig();
  const swrKey = evmAddress
    ? `kasBalances:${settings?.networkId}-${evmAddress}`
    : null;

  const fetcher = async (): Promise<EvmKasBalances> => {
    if (!evmAddress || !cacheKey) return {};

    // Loaded first: the last known balances stand in for a chain that fails,
    // and writes merge into them. An unreadable cache is a miss.
    await evmKasBalanceCache.load(cacheKey).catch(() => {});

    const fresh: EvmKasBalances = {};
    const balances = () => ({ ...evmKasBalanceCache.read(cacheKey), ...fresh });

    await Promise.all(
      chains.map(async (chain) => {
        const chainId = numberToHex(chain.id);
        const client = createPublicClient({
          chain,
          // The 10 s refresh is the retry.
          transport: http(undefined, { retryCount: 0 }),
        });

        try {
          const rawBalance = await client.getBalance({ address: evmAddress });
          fresh[chainId] = { rawBalance, balance: formatEther(rawBalance) };
        } catch (error) {
          // Unknown, not 0: the last known balance stays, or the chain is absent.
          console.error(`Error fetching balance for chain ${chainId}:`, error);
          return;
        }

        // Not awaited: the balance does not wait for storage, nor fail with it.
        evmKasBalanceCache
          .write(cacheKey, chainId, fresh[chainId].balance)
          .catch((error) =>
            console.error(`Error caching balance for chain ${chainId}:`, error),
          );
        // Published as each chain answers, so a hanging one holds nobody back.
        // SWR then drops this fetch's return value (and its onSuccess): that
        // one only counts when no chain answered.
        await mutate(swrKey, balances(), { revalidate: false });
      }),
    );

    return balances();
  };

  return useSWR(swrKey, fetcher, {
    fallbackData,
    // The previous data is another address's (or network's) balance.
    keepPreviousData: false,
    refreshInterval: 10000, // Refresh every 10 seconds
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
  });
}

export function useEvmKasBalances() {
  const evmAddress = useEvmAddress();
  return useEvmKasBalancesByAddress(evmAddress);
}
