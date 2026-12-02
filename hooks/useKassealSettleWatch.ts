import { useEffect } from "react";
import { useSWRConfig } from "swr";
import {
  KASSEAL_POLL_MS,
  kassealTxStatusOf,
  watchKassealSettlement,
} from "@/lib/kasseal/pending";
import { subscribeKassealLanded } from "@/lib/kasseal/activity";

/** useKcc20Tokens' SWR key: the token balances a landed trade moved. */
const isTokenBalances = (key: unknown) =>
  Array.isArray(key) && key[0] === "kcc20Tokens";

/**
 * Follows open Kasseal trades on `/tx` while the popup or a tab is up, on
 * any screen and from the moment it opens (watchKassealSettlement), so
 * leaving Swap for Activity, or closing the popup, does not leave a trade
 * Pending. A trade that lands refetches the token balances at once; KAS
 * follows the wallet's own UTXO subscription. Mounted once, in the root
 * layout.
 */
export function useKassealSettleWatch(pollMs: number = KASSEAL_POLL_MS) {
  const { mutate } = useSWRConfig();
  useEffect(() => watchKassealSettlement(kassealTxStatusOf, pollMs), [pollMs]);
  useEffect(
    () => subscribeKassealLanded(() => void mutate(isTokenBalances)),
    [mutate],
  );
}
