import type {
  Account,
  WalletInfo,
  WalletSettings,
} from "@/contexts/WalletManagerContext";

// Wallet-settings updaters for `setWalletSettings(prev => …)`. Each one runs
// under the wallet-settings lock on the value just read from storage, so it
// finds the wallet and account again there instead of trusting a render's
// snapshot. None of them mutates its input.

export type SelectedAccounts = Record<
  string,
  {
    address: string;
    publicKeys: string[];
    evmPublicKey?: `0x${string}`;
    active: boolean;
  }
>;

export const ACCOUNTS_CHANGED_ERROR =
  "Wallets changed in another window. Review and retry.";

function withWallet(
  prev: WalletSettings,
  walletId: string,
  update: (wallet: WalletInfo) => WalletInfo,
): WalletSettings {
  const index = prev.wallets.findIndex((w) => w.id === walletId);
  if (index < 0) throw new Error("Wallet not found");
  const wallets = [...prev.wallets];
  wallets[index] = update(prev.wallets[index]);
  return { ...prev, wallets };
}

/**
 * The account list after Import / Manage Accounts: keeps the chosen accounts,
 * refreshes their keys, adds the new ones (with their EVM key) and, when
 * given, stores the wallet's legacy flag in the same write.
 */
export function applySelectedAccounts(
  prev: WalletSettings,
  {
    walletId,
    accounts,
    isLegacyWalletEnabled,
    deriveAddress,
  }: {
    walletId: string;
    accounts: SelectedAccounts;
    isLegacyWalletEnabled?: boolean;
    /** The Kaspa address of a new account, from its first public key. */
    deriveAddress: (publicKeys: string[]) => string;
  },
): WalletSettings {
  let selectedAccountIndex = prev.selectedAccountIndex;
  const next = withWallet(prev, walletId, (wallet) => {
    const updated: Account[] = wallet.accounts
      .filter((a) => accounts[`${a.index}`])
      .map((a) => ({ ...a }));

    for (const [index, value] of Object.entries(accounts)) {
      if (!value.active) continue;
      const indexNumber = parseInt(index, 10);
      const existing = updated.find((a) => a.index === indexNumber);
      if (existing) {
        existing.publicKeys = value.publicKeys;
        existing.address = value.address;
        existing.evmPublicKey = value.evmPublicKey;
        continue;
      }
      updated.push({
        index: indexNumber,
        name: `Account ${indexNumber}`,
        address: deriveAddress(value.publicKeys),
        publicKeys: value.publicKeys,
        ...(value.evmPublicKey ? { evmPublicKey: value.evmPublicKey } : {}),
      });
    }

    if (updated.length === 0)
      throw new Error("Oops! Please select at least one account to proceed.");
    updated.sort((a, b) => a.index - b.index);

    const isSelectedAccountRemoved =
      wallet.id === prev.selectedWalletId &&
      !updated.some((a) => a.index === prev.selectedAccountIndex);
    if (prev.selectedAccountIndex === null || isSelectedAccountRemoved)
      selectedAccountIndex = updated[0].index;

    return {
      ...wallet,
      accounts: updated,
      ...(isLegacyWalletEnabled === undefined ? {} : { isLegacyWalletEnabled }),
    };
  });
  return { ...next, selectedAccountIndex };
}

export const setLegacyIn = (
  prev: WalletSettings,
  walletId: string,
  enabled: boolean,
): WalletSettings =>
  withWallet(prev, walletId, (wallet) => ({
    ...wallet,
    isLegacyWalletEnabled: enabled,
  }));

/** A wallet that is gone by now is left alone, as before. */
export const renameWalletIn = (
  prev: WalletSettings,
  walletId: string,
  name: string,
): WalletSettings =>
  prev.wallets.some((w) => w.id === walletId)
    ? withWallet(prev, walletId, (wallet) => ({ ...wallet, name }))
    : prev;

export const markBackedIn = (
  prev: WalletSettings,
  walletId: string,
): WalletSettings =>
  withWallet(prev, walletId, (wallet) => ({ ...wallet, backed: true }));

export function selectAccountIn(
  prev: WalletSettings,
  walletId: string,
  accountIndex?: number,
): WalletSettings {
  if (!prev.wallets.some((w) => w.id === walletId))
    throw new Error("Wallet not found");
  return {
    ...prev,
    selectedWalletId: walletId,
    ...(accountIndex === undefined
      ? {}
      : { selectedAccountIndex: accountIndex }),
  };
}

export function renameAccountIn(
  prev: WalletSettings,
  walletId: string,
  accountIndex: number,
  name: string,
): WalletSettings {
  const wallet = prev.wallets.find((w) => w.id === walletId);
  if (!wallet?.accounts.some((a) => a.index === accountIndex))
    throw new Error("Account not found");
  return {
    ...withWallet(prev, walletId, (w) => ({
      ...w,
      accounts: w.accounts.map((a) =>
        a.index === accountIndex ? { ...a, name } : a,
      ),
    })),
    selectedWalletId: walletId,
    selectedAccountIndex: accountIndex,
  };
}

/**
 * Appends an account whose keys were derived for `account.index`. Throws if
 * another window added an account first, since those keys are for an index
 * that is no longer next.
 */
export function appendAccountIn(
  prev: WalletSettings,
  walletId: string,
  account: Account,
  select: boolean,
): WalletSettings {
  const next = withWallet(prev, walletId, (wallet) => {
    const last = wallet.accounts[wallet.accounts.length - 1];
    if ((last?.index ?? -1) + 1 !== account.index)
      throw new Error(ACCOUNTS_CHANGED_ERROR);
    return { ...wallet, accounts: [...wallet.accounts, account] };
  });
  return select ? { ...next, selectedAccountIndex: account.index } : next;
}
