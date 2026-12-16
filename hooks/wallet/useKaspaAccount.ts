import useWalletManager from "./useWalletManager";

/**
 * The selected account when it is a Kaspa one, else undefined: a spending-seed
 * (ZKas-only) wallet has a `zkas:` address that no Kaspa indexer may receive.
 * Reads `wallet` and `account` from the context, which sets both in the same
 * effect; `walletSettings` leads them by a commit.
 */
export default function useKaspaAccount() {
  const { wallet, account } = useWalletManager();
  if (!wallet || wallet.type === "zkasSeed") return undefined;
  if (!account || account.address.startsWith("zkas:")) return undefined;
  return account;
}

/** What a spending-seed wallet shows where a Kaspa-only screen would be. */
export const ZKAS_ONLY = "This wallet holds ZKAS only.";

/** Tooltip of an action a spending-seed wallet cannot use. */
export const needsKaspaWallet = (action: string) =>
  `${ZKAS_ONLY} ${action} needs a Kaspa wallet.`;
