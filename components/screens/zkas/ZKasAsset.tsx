import { useState } from "react";
import { useNavigate } from "react-router-dom";
import Header from "@/components/GeneralHeader";
import ZKasPaymentNotice from "@/components/zkas/ZKasPaymentNotice";
import zkasIcon from "@/assets/images/network-logos/zkas.svg";
import { useSettings } from "@/hooks/useSettings";
import useZKasAccountState, {
  ZKAS_HISTORY_UNSUPPORTED,
} from "@/hooks/useZKasAccountState";
import { zkasHistoryEntries } from "@/lib/history/from-zkas";
import type { ZKasPaymentRecord } from "@/lib/zkas/payment-journal";
import { HistoryList } from "@/ui/popup/history/HistoryList";
import { historyDetailStatus } from "@/ui/popup/history/HistoryDetail";
import TokenDetailPage, {
  type TokenDetailTab,
} from "@/ui/popup/kcc20/TokenDetailPage";

export const ZKAS_NO_ACCOUNT =
  "Choose a ZKas wallet from the wallet switcher, or import a spending seed in Import Wallet.";

const RECOVERABLE_OFF =
  "Recoverable history is off for this wallet on the connected daemon. Earlier transactions and their details may be absent.";

// As KAS: the ZKas mark is both the asset and its chain; one tx per row.
const ZKAS_ROW_EXTRAS = {
  logo: zkasIcon,
  chainBadge: zkasIcon,
  txCount: 1,
  isSymbolHidden: true,
};

const paymentState = (status: ZKasPaymentRecord["status"]) =>
  status === "preparing"
    ? "still preparing or interrupted"
    : status === "submitting"
      ? "possibly being submitted"
      : "unresolved";

/**
 * ZKAS detail on the shared asset page: History (the daemon's rows through
 * the shared list) and Token info, with Send pinned at the bottom. Daemon
 * settings live in Settings only.
 */
export default function ZKasAsset() {
  const navigate = useNavigate();
  const [settings] = useSettings();
  const hidden = !!settings?.hideBalances;
  const {
    address,
    balance,
    balanceSompi,
    message,
    ready,
    history,
    historyError,
    paymentRecord,
    paymentError,
    clearPayment,
    reload,
    loading,
  } = useZKasAccountState({ history: true });
  const [activeTab, setActiveTab] = useState<TokenDetailTab>("history");
  const toDashboard = () => navigate("/dashboard");

  if (!address) {
    // While the account loads: the top bar only, never a blank page.
    return (
      <div className="flex h-full flex-col px-4 pb-4 pt-6">
        <Header
          variant="asset"
          title="ZKAS"
          onBack={toDashboard}
          onClose={toDashboard}
        />
        {!loading && (
          <span className="text-center text-base font-medium text-daintree-400">
            {ZKAS_NO_ACCOUNT}
          </span>
        )}
      </div>
    );
  }

  // A payment that may have been broadcast blocks another send until reviewed.
  const unresolved =
    paymentRecord !== undefined &&
    paymentRecord !== null &&
    paymentRecord.status !== "success";
  const canSend =
    ready &&
    paymentRecord !== undefined &&
    !unresolved &&
    balanceSompi !== undefined &&
    balanceSompi > 0n;
  const entries = zkasHistoryEntries(history, paymentRecord, { hidden });
  const records = entries.map((entry) => entry.record);
  const detailRows = new Map(entries.map((e) => [e.record.id, e.rows]));
  const unsupported = historyError === ZKAS_HISTORY_UNSUPPORTED;
  const noHistory = !loading && !history && !historyError;
  // Rows render only with a history and no error; otherwise the list shows
  // its unavailable or error message and the payment's row is not there.
  const rowsListed = !!history && !historyError;

  const historyTab = (
    <div className="flex flex-col gap-2">
      {unresolved && (
        <ZKasPaymentNotice
          role="alert"
          notice={`A previous ZKas payment is ${paymentState(paymentRecord.status)}.${
            paymentRecord.txid
              ? ` Possible transaction ID: ${paymentRecord.txid}.`
              : ""
          } ${
            rowsListed
              ? "Check its row below before another send."
              : "ZKas history is unavailable: check this transaction before another send."
          }`}
          actionLabel="I checked history; clear warning"
          onAction={() => void clearPayment()}
        />
      )}
      {paymentError && (
        <p role="alert" className="text-sm text-red-400">
          {paymentError}
        </p>
      )}
      <HistoryList
        records={records}
        isLoading={loading && !history && !historyError}
        isLoadingMore={false}
        // The daemon sends one page: nothing more to load.
        hasMore={false}
        onLoadMore={() => {}}
        error={historyError && !unsupported ? new Error(historyError) : null}
        onRetry={reload}
        unavailableMessage={
          unsupported ? historyError : noHistory ? message : undefined
        }
        emptyMessage={
          history && !history.recoverableHistory
            ? RECOVERABLE_OFF
            : "No recent activity reported by the daemon."
        }
        truncatedMessage={
          history && !history.recoverableHistory ? RECOVERABLE_OFF : undefined
        }
        getRowExtras={() => ZKAS_ROW_EXTRAS}
        getDetailExtras={(record) => ({
          status: historyDetailStatus(record.status),
          rows: detailRows.get(record.id),
        })}
      />
    </div>
  );

  return (
    <TokenDetailPage
      name="ZKAS"
      balance={
        hidden ? "*****" : balance === undefined ? undefined : `${balance} ZKAS`
      }
      // Only while the balance is not final: syncing, incomplete or failed.
      balanceNote={ready ? undefined : message || undefined}
      logo={zkasIcon}
      network="kaspa"
      networkName="ZKas Mainnet"
      activeTab={activeTab}
      onTabChange={setActiveTab}
      history={historyTab}
      onSend={canSend ? () => navigate("/zkas/send") : undefined}
      onBack={toDashboard}
      onClose={toDashboard}
    />
  );
}
