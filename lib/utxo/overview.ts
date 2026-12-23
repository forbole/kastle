import { storage } from "wxt/storage";
import { estimateTransactions, type IUtxoEntry } from "@/wasm/core/kaspa";
import {
  estimateCombine,
  OPTIMIZE_FEE_THRESHOLD_SOMPI,
  sweepSettings,
} from "@/lib/consolidate";
import { isFragmentationError } from "@/lib/kaspa";
import { type AccountUtxo, smallAvailable, totalSompi } from "@/lib/utxo/rows";

/** What Home knows about the account's UTXOs. Bigints are strings: it is stored. */
export type UtxoOverview = {
  /** Every listed UTXO of the account, on all its addresses. */
  utxoCount: number;
  totalSompi: string;
  /** Small, available, and at the address sends spend from. */
  smallCount: number;
  /** The fee of sending everything that address holds. */
  sendFeeSompi: string;
  /** Combining the small ones costs less than they hold. */
  isSmallCombinable: boolean;
  showBanner: boolean;
  /** The balance the overview was computed at. */
  balance: number;
  at: number;
};

const FRESH_MS = 600_000;

export const shouldShowCombineBanner = ({
  smallCount,
  sendFeeSompi,
  isSmallCombinable,
}: {
  smallCount: number;
  sendFeeSompi: bigint;
  isSmallCombinable: boolean;
}) =>
  smallCount >= 2 &&
  sendFeeSompi >= OPTIMIZE_FEE_THRESHOLD_SOMPI &&
  isSmallCombinable;

/** The fee of a whole-balance send; 0 when the balance does not cover it. */
async function wholeBalanceFee(
  entries: readonly IUtxoEntry[],
  address: string,
  networkId: string,
): Promise<bigint> {
  if (entries.length === 0) return 0n;
  try {
    return (
      await estimateTransactions(sweepSettings(entries, address, networkId))
    ).fees;
  } catch (error) {
    if (isFragmentationError(error)) return 0n;
    throw error;
  }
}

export async function computeUtxoOverview({
  rows,
  entries,
  address,
  accountAddresses,
  networkId,
  virtualDaaScore,
  inUse,
  balance,
  now,
}: {
  rows: readonly AccountUtxo[];
  entries: readonly IUtxoEntry[];
  address: string;
  accountAddresses: readonly string[];
  networkId: string;
  virtualDaaScore?: bigint;
  inUse: readonly string[];
  balance: number;
  now: number;
}): Promise<UtxoOverview> {
  const small = smallAvailable(rows, address);
  const sendFeeSompi = await wholeBalanceFee(
    rows
      .filter((row) => row.status === "available" && row.address === address)
      .map((row) => row.entry),
    address,
    networkId,
  );
  // a combine that cannot be built is not offered
  const isSmallCombinable =
    small.length >= 2 &&
    (await estimateCombine({
      entries,
      selected: small.map((row) => row.id),
      accountAddresses,
      changeAddress: address,
      networkId,
      inUse,
      virtualDaaScore,
    }).then(
      () => true,
      () => false,
    ));
  const smallCount = small.length;
  return {
    utxoCount: rows.length,
    totalSompi: totalSompi(rows).toString(),
    smallCount,
    sendFeeSompi: sendFeeSompi.toString(),
    isSmallCombinable,
    showBanner: shouldShowCombineBanner({
      smallCount,
      sendFeeSompi,
      isSmallCombinable,
    }),
    balance,
    at: now,
  };
}

const cacheKey = (networkId: string, address: string) =>
  `local:cache:utxoOverview:${networkId}:${address}` as const;

export async function readUtxoOverviewCache(
  networkId: string,
  address: string,
): Promise<UtxoOverview | undefined> {
  return (
    (await storage.getItem<UtxoOverview>(cacheKey(networkId, address))) ??
    undefined
  );
}

export const writeUtxoOverviewCache = (
  networkId: string,
  address: string,
  overview: UtxoOverview,
): Promise<void> => storage.setItem(cacheKey(networkId, address), overview);

export const clearUtxoOverviewCache = (
  networkId: string,
  address: string,
): Promise<void> => storage.removeItem(cacheKey(networkId, address));

/** Same balance, and read less than 10 minutes ago. */
export const isOverviewFresh = (
  overview: UtxoOverview,
  balance: number,
  now: number,
) => overview.balance === balance && overviewExpiresIn(overview, now) > 0;

/** How long until it is 10 minutes old; 0 or less when it already is. */
export const overviewExpiresIn = (overview: UtxoOverview, now: number) =>
  overview.at + FRESH_MS - now;
