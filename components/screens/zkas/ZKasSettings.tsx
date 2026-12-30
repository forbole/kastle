import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSettings } from "@/hooks/useSettings";
import useStorageState from "@/hooks/useStorageState";
import {
  ZKAS_CONNECTIONS_KEY,
  type ZKasConnections,
} from "@/lib/zkas/connection";
import { Method } from "@/lib/service/methods";
import { sendMessage } from "@/lib/utils";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import {
  DEFAULT_ZKAS_DAEMON_ORIGIN,
  DEFAULT_ZKAS_HISTORY_INDEX_ORIGIN,
} from "@/lib/zkas/history-config";
import type { HistoryGrantListView } from "@/lib/zkas/history-grant";
import DaemonBearerPairing from "./DaemonBearerPairing";
// Relative on purpose: the settings specs stub every "@/" import of this screen.
import useZKasDaemonSetup from "../../../hooks/useZKasDaemonSetup";
import HostedDaemonTerms from "../../zkas/HostedDaemonTerms";
import ZKasServicePage, {
  type ZKasServiceView,
} from "../../../ui/popup/zkas-service/ZKasServicePage";

export default function ZKasSettings() {
  const navigate = useNavigate();
  // Reached from Settings → ZKas wallet service only.
  const onBack = () => navigate("/settings");
  const [settings, , isSettingsLoading] = useSettings();
  const { walletSettings } = useWalletManager();
  const { connect, network } = useZKasDaemonSetup();
  const [connections] = useStorageState<ZKasConnections>(
    ZKAS_CONNECTIONS_KEY,
    {},
  );
  const [url, setUrl] = useState("");
  // Last self-hosted URL, restored when the user switches back from hosted.
  const customUrl = useRef("");
  const [indexUrl, setIndexUrl] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState<ZKasServiceView>("service");
  const [historyGrants, setHistoryGrants] =
    useState<HistoryGrantListView | null>(null);
  const [historyGrantError, setHistoryGrantError] = useState("");
  const [loadingHistoryGrants, setLoadingHistoryGrants] = useState(false);
  const [revokingHistoryOrigin, setRevokingHistoryOrigin] = useState<
    string | null
  >(null);
  const historyRequest = useRef(0);
  const refreshHistoryGrants = useCallback(async () => {
    const request = ++historyRequest.current;
    setLoadingHistoryGrants(true);
    setHistoryGrantError("");
    try {
      const response = await sendMessage<
        HistoryGrantListView & { error?: string }
      >(Method.ZKAS_HISTORY_GRANTS_LIST);
      if (response.error) throw new Error(response.error);
      if (historyRequest.current === request) setHistoryGrants(response);
    } catch (cause) {
      if (historyRequest.current === request) {
        setHistoryGrants(null);
        setHistoryGrantError(
          cause instanceof Error
            ? cause.message
            : "Unable to load history access",
        );
      }
    } finally {
      if (historyRequest.current === request) setLoadingHistoryGrants(false);
    }
  }, []);
  useEffect(() => {
    setHistoryGrants(null);
    if (network === "mainnet") void refreshHistoryGrants();
    return () => {
      historyRequest.current += 1;
    };
  }, [
    network,
    walletSettings?.selectedWalletId,
    walletSettings?.selectedAccountIndex,
    refreshHistoryGrants,
  ]);
  useEffect(() => {
    const saved = network ? settings?.zkasDaemonUrls?.[network] : undefined;
    if (saved && saved !== DEFAULT_ZKAS_DAEMON_ORIGIN)
      customUrl.current = saved;
    setUrl(network ? (saved ?? DEFAULT_ZKAS_DAEMON_ORIGIN) : "");
  }, [settings?.zkasDaemonUrls, network]);
  const hosted = url === DEFAULT_ZKAS_DAEMON_ORIGIN;
  useEffect(() => {
    setIndexUrl(
      network
        ? (settings?.zkasHistoryIndexUrls?.[network] ??
            DEFAULT_ZKAS_HISTORY_INDEX_ORIGIN)
        : "",
    );
  }, [settings?.zkasHistoryIndexUrls, network]);

  const save = async () => {
    setError("");
    setSaving(true);
    try {
      const { failure } = await connect({ daemonUrl: url, indexUrl });
      if (failure) throw failure.cause;
      navigate("/settings");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to save wallet service",
      );
    } finally {
      setSaving(false);
    }
  };

  const disconnect = async (origin: string) => {
    try {
      const response = await sendMessage<{ ok?: boolean; error?: string }>(
        Method.ZKAS_CONNECTION_REMOVE,
        { origin },
      );
      if (response.error || !response.ok)
        throw new Error(response.error ?? "Unable to disconnect website");
      setError("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to disconnect website",
      );
    }
  };

  const revokeHistoryGrant = async (
    origin: string,
    expectedRevision: string,
  ) => {
    setRevokingHistoryOrigin(origin);
    let failure = "";
    try {
      const response = await sendMessage<{ revoked?: boolean; error?: string }>(
        Method.ZKAS_HISTORY_GRANT_REVOKE_SAVED,
        { origin, expectedRevision },
      );
      if (response.error || !response.revoked)
        throw new Error(response.error ?? "Unable to revoke history access");
    } catch (cause) {
      failure =
        cause instanceof Error
          ? cause.message
          : "Unable to revoke history access";
    } finally {
      await refreshHistoryGrants();
      if (failure) setHistoryGrantError(failure);
      setRevokingHistoryOrigin(null);
    }
  };

  // A connect or disconnect error belongs to the tab it happened on.
  const changeView = (next: ZKasServiceView) => {
    if ((next === "websites") !== (view === "websites")) setError("");
    setView(next);
  };

  return (
    <ZKasServicePage
      view={view}
      onViewChange={changeView}
      onBack={onBack}
      onClose={() => navigate("/dashboard")}
      networkName={network ?? "network"}
      hosted={hosted}
      hostedUrl={DEFAULT_ZKAS_DAEMON_ORIGIN}
      hostedTerms={<HostedDaemonTerms />}
      onSelectHosted={() => setUrl(DEFAULT_ZKAS_DAEMON_ORIGIN)}
      onSelectOwn={() => {
        setUrl(customUrl.current);
        changeView("advanced");
      }}
      serviceUrl={url}
      onServiceUrlChange={(value) => {
        setUrl(value);
        if (value !== DEFAULT_ZKAS_DAEMON_ORIGIN) customUrl.current = value;
      }}
      indexUrl={indexUrl}
      onIndexUrlChange={setIndexUrl}
      accessToken={<DaemonBearerPairing draftOrigin={url} />}
      error={error}
      connecting={saving}
      connectDisabled={isSettingsLoading || !network}
      onConnect={() => void save()}
      connectedWebsites={Object.keys(connections)}
      onDisconnect={(origin) => void disconnect(origin)}
      historyAccess={{
        account: historyGrants?.account,
        records: historyGrants?.records,
        error: historyGrantError,
        refreshing: loadingHistoryGrants,
        refreshDisabled: network !== "mainnet",
        revokingOrigin: revokingHistoryOrigin,
        onRefresh: () => void refreshHistoryGrants(),
        onRevoke: (origin, revision) =>
          void revokeHistoryGrant(origin, revision),
      }}
    />
  );
}
