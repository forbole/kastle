import {
  explorerAddressLinks,
  explorerTxLinks,
} from "@/components/screens/Settings";
import type { NetworkType } from "@/contexts/SettingsContext";

/**
 * Where "View TX" leads: the transaction, or the wallet's address when the
 * combine took several, since one link cannot show them all.
 */
export const combineExplorerUrl = (
  networkId: string,
  address: string,
  transactionIds: readonly string[],
) =>
  transactionIds.length === 1
    ? `${explorerTxLinks[networkId as NetworkType]}${transactionIds[0]}`
    : `${explorerAddressLinks[networkId as NetworkType]}${address}`;
