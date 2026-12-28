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
import {
  clearPendingZKasConnect,
  isPendingZKasConnectExpired,
  readPendingZKasConnect,
  startPendingZKasConnect,
  withZKasConnectLock,
  type PendingZKasConnect,
} from "@/lib/zkas/pending-connect";

/**
 * A step that failed after ZKas Mainnet and its sources were saved: the
 * switch stands, the caller reports the cause and something retries later.
 */
export type ZKasDaemonSetupFailure = {
  stage: "register" | "refresh";
  cause: unknown;
};

/**
 * Connects the selected wallet to a ZKas daemon in two steps.
 *
 * `start` records the confirmed setup and asks the browser for both hosts,
 * with no `await` before the request, so the click's user activation reaches
 * the prompt. Chrome closes the popup to show that prompt, which ends the
 * click; the record lets the next popup call `finish`
 * (see useResumeZKasConnect).
 *
 * `finish(id)` checks the daemon answers, then saves the sources, switches to
 * ZKas Mainnet and registers the wallet's viewing key. It runs under a lock,
 * returns `skipped` if the record is gone or was replaced, and always clears
 * the record it ran.
 *
 * `connect` is both, for a popup that stays open. It rejects when nothing was
 * saved (permission denial carries `name === "ZKasPermissionDenied"`). Once
 * the switch is written it resolves, with `failure` set if registration or
 * the Kaspa address refresh failed. Call it straight from a click handler,
 * with no `await` before it.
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

  const start = (input: { daemonUrl: string; indexUrl: string }) => {
    if (isSettingsLoading || !settings || !network)
      throw new Error("Select a supported Kastle network first");
    if (!walletSettings) throw new Error("Wallet settings are still loading");
    // Accept a pasted trailing slash; the stored base URL stays canonical.
    const daemonUrl = canonicalHistoryDaemonOrigin(
      input.daemonUrl.trim().replace(/\/+$/, ""),
    );
    const selectedIndex = canonicalHistoryIndexOrigin(input.indexUrl);
    const origins = [
      ...new Set([
        getZKasDaemonOriginPattern(daemonUrl),
        historyIndexHostPattern(selectedIndex),
      ]),
    ];
    // Recorded first, not awaited: Firefox drops the click's user-action
    // status after the first awaited operation, and the request needs it.
    const { pending, saved } = startPendingZKasConnect({
      daemonUrl,
      indexUrl: selectedIndex,
      origins,
      walletId: walletSettings.selectedWalletId,
      accountIndex: walletSettings.selectedAccountIndex,
      expectedDaemon: settings.zkasDaemonUrls?.mainnet ?? null,
      expectedIndex: settings.zkasHistoryIndexUrls?.mainnet ?? null,
      networkId: settings.networkId,
    });
    // Invoke this directly from the click handler.
    const permissionRequest = browser.permissions.request({ origins });
    return { pending, saved, permissionRequest };
  };

  const connect = async (input: {
    daemonUrl: string;
    indexUrl: string;
  }): Promise<{ failure?: ZKasDaemonSetupFailure }> => {
    const { pending, saved, permissionRequest } = start(input);
    let granted: boolean;
    try {
      granted = await permissionRequest;
    } catch (cause) {
      if (await saved) await clearPendingZKasConnect(pending.id);
      throw cause;
    }
    const recorded = await saved;
    if (!granted) {
      if (recorded) await clearPendingZKasConnect(pending.id);
      const denied = new Error(
        "Daemon and history index access was not granted",
      );
      denied.name = "ZKasPermissionDenied";
      throw denied;
    }
    const { failure, skipped } = await finish(
      pending.id,
      recorded ? undefined : pending,
    );
    if (skipped) {
      // Another popup finished it: done if its sources are the ones saved.
      const latest = await storage.getItem<Settings>(SETTINGS_KEY);
      if (latest?.zkasDaemonUrls?.mainnet !== pending.daemonUrl)
        throw new Error("The ZKas setup was interrupted");
    }
    return { failure };
  };

  /**
   * Finishes the recorded setup `id`. `unrecorded` is the setup itself, for
   * a popup whose record write failed: it can still finish in place.
   */
  const finish = (
    id: string,
    unrecorded?: PendingZKasConnect,
  ): Promise<{ failure?: ZKasDaemonSetupFailure; skipped?: true }> =>
    withZKasConnectLock(async () => {
      const pending = await readPendingZKasConnect();
      if (pending?.id === id) {
        try {
          return await finishPending(pending);
        } finally {
          await clearPendingZKasConnect(id);
        }
      }
      if (unrecorded?.id === id) return finishPending(unrecorded);
      // Finished by another popup, or replaced by a newer attempt.
      return { skipped: true as const };
    });

  const finishPending = async (
    pending: PendingZKasConnect,
  ): Promise<{ failure?: ZKasDaemonSetupFailure }> => {
    if (isPendingZKasConnectExpired(pending))
      throw new Error("The ZKas setup expired");
    const { daemonUrl, indexUrl } = pending;
    const account = await getSelectedZKasAddress();
    if (
      account &&
      (account.walletId !== pending.walletId ||
        account.accountIndex !== pending.accountIndex)
    ) {
      throw new Error("Selected ZKas account changed. Review and retry.");
    }
    await getZKasDaemonBirthday(daemonUrl, "mainnet");
    const latest = await storage.getItem<Settings>(SETTINGS_KEY);
    const latestEnabled = await storage.getItem<boolean>(ZKAS_EXPERIMENTAL_KEY);
    if (
      !latest ||
      !getVisibleWalletNetworks(latest, latestEnabled).includes(ZKAS_MAINNET) ||
      latest.networkId !== pending.networkId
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
          currentWalletSettings.selectedWalletId !== pending.walletId ||
          currentWalletSettings.selectedAccountIndex !== pending.accountIndex
        ) {
          throw new Error("Selected ZKas account changed. Review and retry.");
        }
        needsKaspaAddressRefresh = await switchZKasNetwork(daemonUrl, {
          deferKaspaAddressRefresh: true,
          sources: {
            daemonUrl,
            indexUrl,
            expectedDaemon: pending.expectedDaemon,
            expectedIndex: pending.expectedIndex,
          },
        });
        switched = true;
        if (account)
          await registerSelectedZKasWallet(account, daemonUrl, 0, indexUrl);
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

  return { connect, finish, network };
}
