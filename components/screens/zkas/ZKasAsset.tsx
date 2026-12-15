import { useNavigate } from "react-router-dom";
import Header from "@/components/GeneralHeader";
import { formatZkasAmount } from "@/lib/zkas/amount";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import { useSettings } from "@/hooks/useSettings";
import useZKasAccountState from "@/hooks/useZKasAccountState";
import ZKasHistoryEntry from "./ZKasHistoryEntry";

/** ZKAS detail: balance, address, payment recovery, daemon and recent activity. */
export default function ZKasAsset() {
  const navigate = useNavigate();
  const { wallet } = useWalletManager();
  const [settings, setSettings] = useSettings();
  const showBalance = !settings?.hideBalances;
  const {
    address,
    balance,
    message,
    ready,
    history,
    historyError,
    paymentRecord,
    paymentError,
    clearPayment,
  } = useZKasAccountState({ history: true });
  const toDashboard = () => navigate("/dashboard");

  return (
    <div className="flex h-full flex-col overflow-y-auto p-4 text-white">
      <Header
        title="ZKAS"
        subtitle="ZKas Mainnet · Experimental"
        onBack={toDashboard}
        onClose={toDashboard}
      />
      <div className="space-y-4">
        <div className="rounded-xl border border-daintree-700 bg-daintree-800 p-5">
          <p className="text-sm text-daintree-400">Shielded balance</p>
          <button
            type="button"
            aria-label={showBalance ? "Hide balance" : "Show balance"}
            className="mt-2"
            onClick={() =>
              void setSettings((prev) => ({
                ...prev,
                hideBalances: !prev.hideBalances,
              }))
            }
          >
            <i className={showBalance ? "hn hn-eye-cross" : "hn hn-eye"} />
          </button>
          <p className="mt-2 text-3xl font-semibold">
            {!showBalance
              ? "*****"
              : balance === undefined
                ? "—"
                : `${balance} ZKAS`}
          </p>
          <p className="mt-3 text-sm text-daintree-400" role="status">
            {message}
          </p>
        </div>
        {address && (
          <p className="break-all rounded-xl bg-daintree-800 p-3 text-xs text-daintree-200">
            {address}
          </p>
        )}
        {!address && (
          <p className="text-sm text-daintree-200">
            Choose a ZKas wallet from the wallet switcher, or import a spending
            seed in Import Wallet.
          </p>
        )}
        <div className="flex gap-2">
          <button
            className="flex-1 rounded-full bg-icy-blue-400 p-3 font-semibold disabled:opacity-40"
            disabled={!address}
            onClick={() => navigate("/receive/zkas")}
          >
            Receive
          </button>
          <button
            className="flex-1 rounded-full bg-icy-blue-400 p-3 font-semibold disabled:opacity-40"
            disabled={
              !ready ||
              paymentRecord === undefined ||
              (paymentRecord !== null && paymentRecord.status !== "success")
            }
            onClick={() => navigate("/zkas/send")}
          >
            Send
          </button>
        </div>
        {paymentRecord && paymentRecord.status !== "success" && (
          <div
            role="alert"
            className="space-y-2 rounded-xl border border-amber-500 p-3 text-sm"
          >
            <p>
              A previous ZKas payment is{" "}
              {paymentRecord.status === "preparing"
                ? "still preparing or interrupted"
                : paymentRecord.status === "submitting"
                  ? "possibly being submitted"
                  : "unresolved"}
              . Check recent activity before another send.
            </p>
            {paymentRecord.txid && (
              <p className="break-all text-xs">
                Possible transaction ID: {paymentRecord.txid}
              </p>
            )}
            {paymentError && <p className="text-red-400">{paymentError}</p>}
            <button
              type="button"
              className="rounded-full border border-amber-500 px-3 py-2"
              onClick={() => void clearPayment()}
            >
              I checked history; clear warning
            </button>
          </div>
        )}
        {paymentRecord?.status === "success" && paymentRecord.txid && (
          <p className="break-all text-xs text-daintree-400">
            Last submitted ZKas payment: {paymentRecord.txid}
          </p>
        )}
        <button
          className="w-full rounded-full border border-daintree-700 p-3"
          onClick={() => navigate("/zkas/settings")}
        >
          Configure ZKas daemon
        </button>
        {(wallet?.type === "privateKey" || wallet?.type === "zkasSeed") &&
          address && (
            <button
              className="w-full rounded-full border border-daintree-700 p-3"
              onClick={() => {
                const url = new URL(browser.runtime.getURL("/popup.html"));
                url.hash = `/show-wallet-secret/${wallet.id}/zkas-seed`;
                void browser.tabs.create({ url: url.toString() });
              }}
            >
              Back up ZKas spending seed
            </button>
          )}
        {paymentError && !paymentRecord && (
          <p role="alert" className="text-xs text-red-400">
            {paymentError}
          </p>
        )}
        <section aria-label="Recent ZKas activity" className="space-y-2">
          <h2 className="font-semibold">Recent activity</h2>
          {historyError && (
            <p role="alert" className="text-xs text-red-400">
              {historyError}
            </p>
          )}
          {history && !history.recoverableHistory && (
            <p className="text-xs text-daintree-400">
              Recoverable history is off for this wallet on the connected
              daemon. Earlier transactions and their details may be absent.
            </p>
          )}
          {history?.pendingOutgoing?.map((row, index) => (
            <div
              key={`pending-${row.txid}-${index}`}
              className="rounded-lg bg-daintree-800 p-3 text-xs"
            >
              <p>Pending shielded spend</p>
              <p className="break-all text-daintree-400">
                Transaction ID: {row.txid}
              </p>
              <p>
                Input note value:{" "}
                {showBalance
                  ? row.amountSompiExact === undefined
                    ? "Not available"
                    : `${formatZkasAmount(BigInt(row.amountSompiExact))} ZKAS`
                  : "*****"}
              </p>
              <p className="text-daintree-400">
                The input note value may differ from the payment amount.
              </p>
            </div>
          ))}
          {history?.rows.map((row) => (
            <ZKasHistoryEntry
              key={`${row.kind}-${row.txid}`}
              row={row}
              showBalance={showBalance}
            />
          ))}
          {history &&
            history.rows.length === 0 &&
            !history.pendingOutgoing?.length && (
              <p className="text-xs text-daintree-400">
                No recent activity reported by the daemon.
              </p>
            )}
        </section>
        <p className="text-xs text-daintree-400">
          Your chosen daemon can see your full viewing key and shielded
          activity. Kastle keeps the spending seed local.
        </p>
      </div>
    </div>
  );
}
