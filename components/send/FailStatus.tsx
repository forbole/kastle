import { explorerTxLinks } from "@/components/screens/Settings.tsx";
import { useNavigate } from "react-router-dom";
import React from "react";
import failImage from "@/assets/images/fail.png";
import Header from "@/components/GeneralHeader";
import ClipboardCopy from "@/components/dashboard/ClipboardCopy";
import { DiagnosticReport } from "@/lib/diagnostics";
import { useFormContext } from "react-hook-form";
import { KasSendForm } from "@/components/send/kas-send/KasSend";
import { TokenOperationFormData } from "@/components/send/krc20-send/Krc20Transfer";
import { NetworkType } from "@/contexts/SettingsContext.tsx"; // Types for props

// Types for props
interface FailProps {
  // A chain with no explorer here (ZKAS): null hides "View in explorer".
  explorerTxLink?: string | null;
  transactionIds?: string[] | undefined;
  // Replaces the generic copy when the caller knows why the send failed.
  reason?: string;
  // built from the thrown value; null when scrubbing failed: no copy control
  report?: DiagnosticReport | null;
  // The reason carries an unbroken token (a 64-hex txid): let it wrap anywhere.
  wrapReason?: boolean;
  // Ways out of this failure besides Close.
  actions?: { label: string; onClick: () => void }[];
}

export const FailStatus = ({
  transactionIds,
  reason,
  report,
  explorerTxLink: explorerOverride,
  wrapReason = false,
  actions = [],
}: FailProps) => {
  const navigate = useNavigate();
  const { watch } = useFormContext<KasSendForm | TokenOperationFormData>();
  const { networkId } = useRpcClientStateful();
  const formFields = watch();

  const explorerTxLink =
    explorerOverride === undefined
      ? explorerTxLinks[networkId ?? NetworkType.Mainnet]
      : explorerOverride;

  const onClose = () => {
    navigate("/dashboard");
  };

  const isKrc20Operation = "opData" in formFields;

  const openTransactions = () => {
    for (const transactionId of transactionIds ?? []) {
      browser.tabs.create({
        url: `${explorerTxLink}${transactionId}`,
      });
    }
  };

  return (
    <div className="flex h-full flex-col">
      <Header title="Oops!" showPrevious={false} showClose={false} />

      <div className="mt-20 flex flex-1 flex-col justify-between">
        <div className="flex flex-col items-center gap-4">
          <img
            src={failImage}
            alt="Warning"
            className="mx-auto aspect-[686/240] w-full max-w-[343px]"
          />
          <div className="flex flex-col gap-2 text-center">
            <span className="text-xl font-semibold text-red-500">
              Sorry, Your Majesty.
            </span>
            {reason ? (
              <span
                className={
                  wrapReason
                    ? "px-2 text-sm text-gray-500 [overflow-wrap:anywhere]"
                    : "px-2 text-sm text-gray-500"
                }
              >
                {reason}
              </span>
            ) : isKrc20Operation ? (
              <span className="px-2 text-sm text-gray-500">
                {
                  "It seems the alchemists have faltered in their craft, and your token could not be forged."
                }
                <br />
                {"Please try again later."}
              </span>
            ) : (
              <span className="px-2 text-sm text-gray-500">
                {"The carriage couldn't deliver your KAS this time."}
                <br />
                {"Please check the recipient's address or try again later."}
              </span>
            )}
          </div>
          {explorerTxLink !== null && transactionIds?.length !== 0 && (
            <button
              type="button"
              onClick={openTransactions}
              className="flex items-center gap-2"
            >
              <span className="text-sm font-semibold text-icy-blue-400">
                View in explorer
              </span>
              {(transactionIds?.length ?? 0) > 1 && (
                <span className="flex size-4 items-center justify-center rounded-full bg-white/10 p-3 text-xs font-medium text-white">
                  {transactionIds?.length}
                </span>
              )}
              <i className="hn hn-external-link text-icy-blue-400"></i>
            </button>
          )}
          {actions.map(({ label, onClick }) => (
            <button
              key={label}
              type="button"
              onClick={onClick}
              className="flex min-h-[44px] items-center"
            >
              <span className="text-sm font-semibold text-icy-blue-400">
                {label}
              </span>
            </button>
          ))}
          {report && (
            <ClipboardCopy
              textToCopy={JSON.stringify(report)}
              className="flex min-h-[44px] cursor-pointer items-center gap-2"
            >
              <span className="text-sm font-semibold text-icy-blue-400">
                Copy logs
              </span>
            </ClipboardCopy>
          )}
        </div>

        <button
          onClick={onClose}
          className="flex justify-center rounded-full bg-icy-blue-400 py-4 text-base font-medium text-white"
        >
          Close
        </button>
      </div>
    </div>
  );
};
