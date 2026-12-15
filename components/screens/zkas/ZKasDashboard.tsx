import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowDown, ArrowUp } from "lucide-react";
import zkasIcon from "@/assets/images/network-logos/zkas.svg";
import DashboardFrame, {
  DashboardAction,
} from "@/components/dashboard/DashboardFrame";
import { ROW } from "@/components/dashboard/TokenListItem";
import TokenRow from "@/ui/popup/dashboard/TokenRow";
import { useSettings } from "@/hooks/useSettings";
import useZKasAccountState from "@/hooks/useZKasAccountState";

const tabs = ["Assets"] as const;

/**
 * The wallet dashboard on ZKas Mainnet: shielded balance, Send and Receive,
 * and the ZKAS row that opens its detail. No Kaspa hook mounts here: the
 * selected account's address may be a ZKas one.
 */
export default function ZKasDashboard() {
  const navigate = useNavigate();
  const [settings] = useSettings();
  const showBalance = !settings?.hideBalances;
  const [activeTab, setActiveTab] = useState<(typeof tabs)[number]>("Assets");
  const {
    address,
    balance,
    message,
    ready,
    paymentRecord,
    paymentError,
    reload,
    loading,
  } = useZKasAccountState({ history: false });

  // A payment that may have been broadcast blocks another send until reviewed.
  const unresolvedPayment =
    paymentRecord !== undefined &&
    paymentRecord !== null &&
    paymentRecord.status !== "success";
  const canSend = ready && paymentRecord !== undefined && !unresolvedPayment;
  const notice = unresolvedPayment
    ? "A previous ZKas payment needs review before another send."
    : paymentError && !paymentRecord
      ? paymentError
      : "";
  const noAccount = !address && !loading;

  return (
    <DashboardFrame
      banner={
        <div className="-mx-3 bg-icy-blue-400/10 px-4 py-1.5 text-center text-icy-blue-400">
          ZKas Mainnet · Experimental
        </div>
      }
      headline={
        <div className="relative flex items-center">
          <span className="text-center text-4xl font-semibold text-white">
            {!showBalance
              ? "***** ZKAS"
              : balance === undefined
                ? "—"
                : `${balance} ZKAS`}
          </span>
        </div>
      }
      subline={
        <div className="flex min-h-[44px] flex-col items-center gap-2 pt-2 text-center text-sm">
          <p role="status" className="text-daintree-400">
            {message}
          </p>
          {!ready && (
            <button
              type="button"
              disabled={loading}
              onClick={reload}
              className="font-semibold text-icy-blue-400 disabled:opacity-40"
            >
              Refresh
            </button>
          )}
          {notice && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
              <span>{notice}</span>
              <button
                type="button"
                className="flex-none font-semibold underline"
                onClick={() => navigate("/zkas-asset")}
              >
                Review
              </button>
            </div>
          )}
        </div>
      }
      actions={
        <>
          <DashboardAction
            icon={ArrowUp}
            label="Send"
            onClick={() => navigate("/zkas/send")}
            disabled={!canSend}
          />
          <DashboardAction
            icon={ArrowDown}
            label="Receive"
            onClick={() => navigate("/receive/zkas")}
            disabled={!address}
          />
        </>
      }
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
    >
      <div className="mb-4 flex flex-col items-stretch gap-2">
        {noAccount ? (
          <p className="text-sm text-daintree-200">
            Choose a ZKas wallet from the wallet switcher, or import a spending
            seed in Import Wallet.
          </p>
        ) : (
          <div
            data-testid="zkas-row"
            className={`${ROW} cursor-pointer`}
            onClick={() => navigate("/zkas-asset")}
          >
            <TokenRow
              logo={zkasIcon}
              chainLogo={zkasIcon}
              ticker="ZKAS"
              balance={showBalance ? (balance ?? "—") : "*****"}
            />
          </div>
        )}
      </div>
    </DashboardFrame>
  );
}
