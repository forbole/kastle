import { useSettings } from "@/hooks/useSettings";
import { getZKasDaemonOriginPattern } from "@/lib/zkas/client";
import { SETTINGS_KEY, type Settings } from "@/contexts/SettingsContext";
import useStorageState from "@/hooks/useStorageState";
import {
  getVisibleWalletNetworks,
  ZKAS_EXPERIMENTAL_KEY,
  ZKAS_MAINNET,
} from "@/lib/wallet-network";
import {
  getZKasDaemonBirthday,
  getSelectedZKasAddress,
  registerSelectedZKasWallet,
} from "@/lib/zkas/popup-client";
import useSwitchNetwork from "@/hooks/useSwitchNetwork";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import {
  WALLET_SETTINGS,
  type WalletSettings,
} from "@/contexts/WalletManagerContext";
import { withWalletSettingsLock } from "@/lib/wallet-settings-storage";
import {
  canonicalHistoryDaemonOrigin,
  canonicalHistoryIndexOrigin,
  historyIndexHostPattern,
} from "@/lib/zkas/history-config";
import { NetworkType } from "@/lib/network-type";

/**
 * A step that failed after ZKas Mainnet and its sources were saved: the
 * switch stands, the caller reports the cause and something retries later.
 */
export type ZKasDaemonSetupFailure = {
  stage: "register" | "refresh";
  cause: unknown;
};

/**
 * Connects the selected wallet to a ZKas daemon: asks the browser for both
 * hosts, checks the daemon answers, then saves the sources, switches to ZKas
 * Mainnet and registers the wallet's viewing key.
 *
 * `connect` rejects when nothing was saved (permission denial carries
 * `name === "ZKasPermissionDenied"`). Once the switch is written it resolves,
 * with `failure` set if registration or the Kaspa address refresh failed.
 * Call it straight from a click handler, with no `await` before it.
 */
export default function useZKasDaemonSetup() {
  const [settings, , isSettingsLoading] = useSettings();
  const { walletSettings, refreshKaspaAddresses } = useWalletManager();
  const { switchZKasNetwork } = useSwitchNetwork();
  const [enabled, , isGateLoading] = useStorageState<boolean | null>(
    ZKAS_EXPERIMENTAL_KEY,
    null,
  );
  const network =
    !isGateLoading &&
    settings &&
    getVisibleWalletNetworks(settings, enabled).includes(ZKAS_MAINNET)
      ? ("mainnet" as const)
      : undefined;

  const connect = async (input: {
    daemonUrl: string;
    indexUrl: string;
  }): Promise<{ failure?: ZKasDaemonSetupFailure }> => {
    if (isSettingsLoading || !settings || !network)
      throw new Error("Select a supported Kastle network first");
    if (!walletSettings) throw new Error("Wallet settings are still loading");
    // Accept a pasted trailing slash; the stored base URL stays canonical.
    const daemonUrl = canonicalHistoryDaemonOrigin(
      input.daemonUrl.trim().replace(/\/+$/, ""),
    );
    const selectedIndex = canonicalHistoryIndexOrigin(input.indexUrl);
    const expectedWalletId = walletSettings.selectedWalletId;
    const expectedAccountIndex = walletSettings.selectedAccountIndex;
    const origins = [
      ...new Set([
        getZKasDaemonOriginPattern(daemonUrl),
        historyIndexHostPattern(selectedIndex),
      ]),
    ];
    // Invoke this directly from the click handler. Firefox drops the required
    // user-action status after the first awaited operation.
    const permissionRequest = browser.permissions.request({
      origins,
    });
    const granted = await permissionRequest;
    if (!granted) {
      const denied = new Error(
        "Daemon and history index access was not granted",
      );
      denied.name = "ZKasPermissionDenied";
      throw denied;
    }
    const account = await getSelectedZKasAddress();
    if (
      account &&
      (account.walletId !== expectedWalletId ||
        account.accountIndex !== expectedAccountIndex)
    ) {
      throw new Error("Selected ZKas account changed. Review and retry.");
    }
    await getZKasDaemonBirthday(daemonUrl, network);
    const latest = await storage.getItem<Settings>(SETTINGS_KEY);
    const latestEnabled = await storage.getItem<boolean>(ZKAS_EXPERIMENTAL_KEY);
    if (
      !latest ||
      !getVisibleWalletNetworks(latest, latestEnabled).includes(ZKAS_MAINNET) ||
      latest.networkId !== settings.networkId
    ) {
      throw new Error(
        "Kastle network changed. Review the daemon setting again.",
      );
    }
    let needsKaspaAddressRefresh = false;
    let switched = false;
    let failure: ZKasDaemonSetupFailure | undefined;
    try {
      await withWalletSettingsLock(async () => {
        const currentWalletSettings =
          await storage.getItem<WalletSettings>(WALLET_SETTINGS);
        if (
          !currentWalletSettings ||
          currentWalletSettings.selectedWalletId !== expectedWalletId ||
          currentWalletSettings.selectedAccountIndex !== expectedAccountIndex
        ) {
          throw new Error("Selected ZKas account changed. Review and retry.");
        }
        needsKaspaAddressRefresh = await switchZKasNetwork(daemonUrl, {
          deferKaspaAddressRefresh: true,
          sources: {
            daemonUrl,
            indexUrl: selectedIndex,
            expectedDaemon: settings.zkasDaemonUrls?.mainnet ?? null,
            expectedIndex: settings.zkasHistoryIndexUrls?.mainnet ?? null,
          },
        });
        switched = true;
        if (account)
          await registerSelectedZKasWallet(
            account,
            daemonUrl,
            0,
            selectedIndex,
          );
      });
    } catch (cause) {
      // Nothing was saved before the switch: the caller keeps its form open.
      if (!switched) throw cause;
      failure = { stage: "register", cause };
    }
    if (needsKaspaAddressRefresh) {
      try {
        await refreshKaspaAddresses(NetworkType.Mainnet);
      } catch (cause) {
        if (!failure) failure = { stage: "refresh", cause };
      }
    }
    return { failure };
  };

  return { connect, network };
}
