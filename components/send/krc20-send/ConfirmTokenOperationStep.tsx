import React from "react";
import { useFormContext } from "react-hook-form";
import signImage from "@/assets/images/sign.png";
import { useNavigate } from "react-router-dom";
import Header from "@/components/GeneralHeader.tsx";
import { TokenOperationFormData } from "@/components/send/krc20-send/Krc20Transfer";
import {
  applyDecimal,
  buildCommitRevealScript,
  computeOperationFees,
  Operation,
} from "@/lib/krc20.ts";
import { PublicKey } from "@/wasm/core/kaspa";
import { useKasFeeEstimate } from "@/hooks/useKasFeeEstimate";
import { formatToken } from "@/lib/utils.ts";
import { useTokenInfo } from "@/hooks/kasplex/useTokenInfo";
import { formatUsdAmount } from "@/lib/utils.ts";
import useKaspaPrice from "@/hooks/useKaspaPrice.ts";
import { Tooltip } from "react-tooltip";
import useCurrencyValue from "@/hooks/useCurrencyValue.ts";
import { useKrc20Prices } from "@/hooks/kasplex/useKrc20Prices";
import { textEllipsis } from "@/lib/utils.ts";
import HoverShowAllCopy from "@/components/HoverShowAllCopy.tsx";
import useWalletManager from "@/hooks/wallet/useWalletManager";

export const ConfirmTokenOperationStep = ({
  onNext,
  onBack,
}: {
  onNext?: () => void;
  onBack?: () => void;
}) => {
  const { watch } = useFormContext<TokenOperationFormData>();
  const kaspaPrice = useKaspaPrice();
  const { account } = useWalletManager();

  const { opData, domain } = watch();
  const { krc20Fee, forboleFee } = computeOperationFees(opData.op as Operation);

  const scriptHex = useMemo(() => {
    const pubKeyHex = account?.publicKeys?.[0];
    if (!pubKeyHex || !opData?.op || !opData?.tick) return undefined;
    try {
      return buildCommitRevealScript(
        new PublicKey(pubKeyHex),
        "krc-20",
        opData,
      ).toString();
    } catch {
      return undefined;
    }
  }, [account?.publicKeys?.[0], opData]);

  const { fee: commitFee } = useKasFeeEstimate();
  const { fee: revealFee } = useKasFeeEstimate(
    scriptHex ? { scriptsHexes: [scriptHex] } : undefined,
  );
  const kaspaFee = ((commitFee ?? 0) + (revealFee ?? 0)) / 1e8;
  const totalFees = krc20Fee + kaspaFee + forboleFee;
  const { price } = useKrc20Prices(
    opData.op === "mint" ? opData.tick : undefined,
  );
  const { data: tokenInfoResponse } = useTokenInfo(
    opData.op !== "deploy" ? opData.tick : undefined,
  );

  const tokenInfo = tokenInfoResponse?.result?.[0];

  const { toFloat: toFloatForExisting } = applyDecimal(tokenInfo?.dec);

  const tokenId = tokenInfo?.mod === "mint" ? tokenInfo?.tick : tokenInfo?.ca;
  const tokenName =
    tokenInfo?.mod === "mint" ? tokenInfo?.tick : tokenInfo?.name;

  const amount = toFloatForExisting(parseInt(opData.amt, 10));
  const fiatAmount = amount * (price ?? 0);
  const fiatFees = totalFees * kaspaPrice.kaspaPrice;
  const { amount: amountCurrency, code: amountCurrencyCode } =
    useCurrencyValue(fiatAmount);
  const { amount: feesCurrency, code: feesCurrencyCode } =
    useCurrencyValue(fiatFees);

  return (
    <TokenConfirmView
      showAddresses={opData.op === "transfer"}
      recipient={opData.to}
      domain={domain}
      tokenName={tokenName}
      tokenId={tokenInfo?.mod === "issue" ? (tokenId ?? "") : undefined}
      amount={amount}
      amountFiat={formatUsdAmount(amountCurrency, amountCurrencyCode)}
      fee={`${formatToken(totalFees, 3)} KAS`}
      feeFiat={formatUsdAmount(feesCurrency, feesCurrencyCode)}
      feeTooltip={
        forboleFee > 0
          ? `${formatToken(krc20Fee, 3)} KAS for KRC20 fees, ${formatToken(kaspaFee, 3)} KAS for Kaspa network fees and ${formatToken(forboleFee, 3)} KAS for Kastle fees.`
          : `${formatToken(krc20Fee, 3)} KAS for KRC20 fees and ${formatToken(kaspaFee, 3)} KAS for Kaspa network fees.`
      }
      onNext={onNext}
      onBack={onBack}
    />
  );
};

// The token confirm screen; every value arrives display-ready, so any token
// standard can fill it.
export const TokenConfirmView = ({
  showAddresses = true,
  recipient,
  domain,
  tokenName,
  tokenId,
  amount,
  amountFiat,
  fee,
  feeFiat,
  feeTooltip,
  isConfirming = false,
  chipLabel = "Kaspa",
  sender,
  lockWhileConfirming = false,
  onNext,
  onBack,
}: {
  showAddresses?: boolean;
  recipient: string;
  domain?: string;
  tokenName?: string;
  // Shown copyable under the name, e.g. a KRC-20 issue CA or a KCC-20 covenant id.
  tokenId?: string;
  amount: React.ReactNode;
  amountFiat: string;
  fee: string;
  feeFiat: string;
  feeTooltip?: string;
  // Spinner in place of "Confirm" while the caller signs.
  isConfirming?: boolean;
  // The chip on both address rows: the network, or the token standard.
  chipLabel?: string;
  // The sending address; defaults to the selected Kaspa account's.
  sender?: string;
  // While confirming, hide Close and ask to keep the window open: the outcome
  // shows only here (a ZKAS payment is prepared and sent in this step).
  lockWhileConfirming?: boolean;
  onNext?: () => void;
  onBack?: () => void;
}) => {
  const navigate = useNavigate();
  const { account } = useWalletManager();

  const onClose = () => {
    navigate("/dashboard");
  };

  return (
    <>
      <Header
        title="Confirm"
        onClose={onClose}
        onBack={onBack}
        showPrevious={!!onBack}
        showClose={!(lockWhileConfirming && isConfirming)}
      />

      <div className="flex min-h-0 flex-col gap-2">
        <img
          alt="castle"
          className="aspect-[686/240] w-full max-w-[343px] self-center"
          src={signImage}
        />

        <div className="thin-scrollbar flex min-h-0 flex-1 flex-col gap-2 overflow-y-scroll pr-1">
          {/* Sender */}
          {showAddresses && (
            <div className="flex flex-col gap-2 rounded-lg border border-daintree-700 bg-daintree-800 p-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Send from</span>
                <span className="border-1 rounded-full border border-icy-blue-400 px-1 text-[0.625rem] font-medium text-icy-blue-400">
                  {chipLabel}
                </span>
              </div>
              <span className="break-all text-xs text-daintree-400">
                {sender ?? account?.address}
              </span>
            </div>
          )}

          {/* Recipient */}
          {showAddresses && (
            <div className="flex flex-col gap-2 rounded-lg border border-daintree-700 bg-daintree-800 p-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">
                  Send to
                  <a className="text-icy-blue-400">
                    {!!domain && ` ${domain}`}
                  </a>
                </span>
                <span className="border-1 rounded-full border border-icy-blue-400 px-1 text-[0.625rem] font-medium text-icy-blue-400">
                  {chipLabel}
                </span>
              </div>
              <span className="break-all text-xs text-daintree-400">
                {recipient}
              </span>
            </div>
          )}

          <ul className="mt-3 flex flex-col rounded-lg bg-daintree-800">
            <li className="-mt-px inline-flex items-center gap-x-2 border border-daintree-700 px-4 py-3 text-sm first:mt-0 first:rounded-t-lg last:rounded-b-lg">
              <div className="flex w-full items-start justify-between">
                <span className="font-medium">Ticker</span>
                <div className="flex flex-col items-end">
                  <span className="font-medium">{tokenName}</span>
                  {tokenId !== undefined && (
                    <HoverShowAllCopy text={tokenId} tooltipWidth="22rem">
                      <span className="cursor-pointer text-xs text-daintree-400">
                        {textEllipsis(tokenId)}
                      </span>
                    </HoverShowAllCopy>
                  )}
                </div>
              </div>
            </li>
            <li className="-mt-px inline-flex items-center gap-x-2 border border-daintree-700 px-4 py-3 text-sm first:mt-0 first:rounded-t-lg last:rounded-b-lg">
              <div className="flex w-full items-start justify-between">
                <span className="font-medium">Sending amount</span>
                <div className="flex flex-col text-right">
                  <span className="font-medium">{amount}</span>
                  <span className="text-xs text-daintree-400">
                    {amountFiat}
                  </span>
                </div>
              </div>
            </li>

            <li className="-mt-px inline-flex items-center gap-x-2 border border-daintree-700 px-4 py-3 text-sm first:mt-0 first:rounded-t-lg last:rounded-b-lg">
              <div className="flex w-full items-start justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-medium">Fee</span>
                  <i
                    className="hn hn-info-circle text-lg"
                    data-tooltip-id="info-tooltip"
                    data-tooltip-content={feeTooltip}
                  ></i>
                  <Tooltip
                    id="info-tooltip"
                    style={{
                      backgroundColor: "#374151",
                      fontSize: "12px",
                      fontWeight: 600,
                      padding: "2px 8px",
                      // Long text wraps inside the 375px popup.
                      maxWidth: "calc(100vw - 32px)",
                      textAlign: "center",
                    }}
                  />
                </div>
                <div className="flex flex-col text-right">
                  <span className="font-medium">{fee}</span>
                  <span className="text-xs text-daintree-400">{feeFiat}</span>
                </div>
              </div>
            </li>
          </ul>
        </div>
      </div>

      <button
        onClick={onNext}
        disabled={isConfirming}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-icy-blue-400 py-4 text-lg font-medium text-white transition-colors hover:bg-icy-blue-600 disabled:bg-daintree-800 disabled:text-[#4B5563]"
      >
        {isConfirming ? (
          <div
            className="inline-block size-5 animate-spin self-center rounded-full border-[3px] border-current border-t-[#A2F5FF] text-icy-blue-600"
            role="status"
            aria-label="loading"
          />
        ) : (
          "Confirm"
        )}
      </button>
      {lockWhileConfirming && isConfirming && (
        <p role="status" className="mt-2 text-center text-sm text-daintree-400">
          Sending… Keep this window open.
        </p>
      )}
    </>
  );
};
