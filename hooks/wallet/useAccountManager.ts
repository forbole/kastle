import {
  LegacyAccountFactory as KaspaLegacyAccountFactory,
  AccountFactory as KaspaAccountFactory,
} from "@/lib/wallet/account-factory";
import useRpcClientStateful from "@/hooks/useRpcClientStateful";
import { PublicKey } from "@/wasm/core/kaspa";
import useKeyring from "@/hooks/useKeyring";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import useKaspaBackgroundSigner from "./useKaspaBackgroundSigner";
import useEvmBackgroundSigner from "./useEvmBackgroundSigner";
import { useSettings } from "../useSettings";
import {
  appendAccountIn,
  applySelectedAccounts,
  renameAccountIn,
  selectAccountIn,
  type SelectedAccounts,
} from "@/lib/wallet-settings-updates";

export default function useAccountManager() {
  const { rpcClient, networkId } = useRpcClientStateful();
  const { walletSettings, setWalletSettings, account } = useWalletManager();
  const keyring = useKeyring();
  const kaspaBackgroundSigner = useKaspaBackgroundSigner();
  const evmBackgroundSigner = useEvmBackgroundSigner();
  const [settings] = useSettings();

  // Function to add a new account to the wallet
  const addAccount = async (
    walletId: string,
    select: boolean | undefined = false,
  ) => {
    if (!rpcClient || !networkId) {
      throw new Error("RPC client and settings not loaded");
    }
    if (!walletSettings) {
      throw new Error("Wallet manager not initialized");
    }

    const wallet = walletSettings.wallets.find((w) => walletId === w.id);

    if (!wallet) {
      throw new Error(`Wallet ${walletId} not found`);
    }
    if (wallet.type === "zkasSeed") {
      throw new Error("Imported ZKas seed wallets support only account 0");
    }

    const lastAccount = wallet.accounts[wallet.accounts.length - 1];
    const nextIndex = lastAccount.index + 1;

    const walletIsLegacy = wallet.isLegacyWalletEnabled ?? false;

    const { publicKeys: kaspaPublicKeys } =
      await kaspaBackgroundSigner.getPublicKeys({
        walletId,
        accountIndex: nextIndex,
        isLegacy: walletIsLegacy,
      });
    const kaspaAddress = new PublicKey(kaspaPublicKeys[0])
      .toAddress(networkId)
      .toString();

    const shouldUseLegacy = settings?.isLegacyEvmAddressEnabled ?? false;

    const { publicKey: evmPublicKey } = await evmBackgroundSigner.getPublicKey({
      walletId,
      accountIndex: nextIndex,
      isLegacy: shouldUseLegacy,
      isKastleLegacy: walletIsLegacy,
    });

    // The keys are for `nextIndex`; the updater refuses if another window
    // added an account meanwhile.
    await setWalletSettings((prev) =>
      appendAccountIn(
        prev,
        walletId,
        {
          address: kaspaAddress,
          name: `Account ${nextIndex}`,
          index: nextIndex,
          publicKeys: kaspaPublicKeys,
          evmPublicKey,
        },
        select,
      ),
    );

    return kaspaAddress;
  };

  // Function to select an account in the wallet
  const selectAccount = async (
    walletId: string,
    accountIndex: number | undefined = undefined,
  ) => {
    if (!walletSettings) {
      throw new Error("Wallet manager not initialized");
    }

    await setWalletSettings((prev) =>
      selectAccountIn(prev, walletId, accountIndex),
    );
  };

  // Function to update selected accounts in the wallet
  // Function to update selected accounts in the wallet, and its legacy flag
  // when given: one write, so the two cannot conflict with each other.
  const updateSelectedAccounts = async ({
    walletId,
    accounts,
    isLegacyWalletEnabled,
  }: {
    walletId: string;
    accounts: SelectedAccounts;
    isLegacyWalletEnabled?: boolean;
  }) => {
    if (!rpcClient || !networkId) {
      throw new Error("RPC client and settings not loaded");
    }
    if (!walletSettings) {
      throw new Error("Wallet manager not initialized");
    }

    await setWalletSettings((prev) =>
      applySelectedAccounts(prev, {
        walletId,
        accounts,
        isLegacyWalletEnabled,
        deriveAddress: (publicKeys) =>
          new PublicKey(publicKeys[0]).toAddress(networkId).toString(),
      }),
    );
  };

  // Function to rename an account in the wallet
  const renameAccount = async ({
    name,
    walletId,
    accountIndex,
  }: {
    name: string;
    walletId: string;
    accountIndex: number;
  }) => {
    if (!walletSettings) {
      throw new Error("Wallet manager not initialized");
    }

    const account = walletSettings.wallets
      .find((w) => w.id === walletId)
      ?.accounts?.find((a) => a.index === accountIndex);

    if (!account) {
      throw new Error("Account not found");
    }

    await setWalletSettings((prev) =>
      renameAccountIn(prev, walletId, accountIndex, name),
    );
  };

  const getAccountPrivateKey = async ({
    walletId,
    password,
  }: {
    walletId: string;
    accountIndex: number;
    password: string;
  }) => {
    if (!rpcClient || !networkId) {
      throw new Error("RPC client and settings not loaded");
    }
    if (!walletSettings) {
      throw new Error("Wallet manager not initialized");
    }

    const { walletSecret } = await keyring.getWalletSecret({
      walletId,
      password,
    });

    const wallet = walletSettings.wallets.find((w) => w.id === walletId);
    if (!wallet) {
      throw new Error(`Wallet ${walletId} not found`);
    }

    const isLegacyEnabled = wallet.isLegacyWalletEnabled ?? false;
    const factory = isLegacyEnabled
      ? new KaspaLegacyAccountFactory()
      : new KaspaAccountFactory();

    if (walletSecret.type !== "privateKey") {
      throw new Error("Cannot get private key from mnemonic wallet");
    } else {
      return walletSecret.value;
    }
  };

  return {
    account,
    addAccount,
    selectAccount,
    updateSelectedAccounts,
    renameAccount,
    getAccountPrivateKey,
  };
}
