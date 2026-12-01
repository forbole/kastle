import { useEffect } from "react";
import {
  KASSEAL_POLL_MS,
  kassealTxStatusOf,
  watchKassealSettlement,
} from "@/lib/kasseal/pending";

/**
 * Follows open Kasseal trades on `/tx` while the popup or tab is up, on any
 * screen (watchKassealSettlement), so leaving Swap for Activity does not
 * leave a trade Pending. Mounted once, at the root layout.
 */
export function useKassealSettleWatch(pollMs: number = KASSEAL_POLL_MS) {
  useEffect(() => watchKassealSettlement(kassealTxStatusOf, pollMs), [pollMs]);
}
