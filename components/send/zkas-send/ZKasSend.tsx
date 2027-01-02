import { useNavigate } from "react-router-dom";
import { FormProvider, useForm } from "react-hook-form";
import Header from "@/components/GeneralHeader";
import {
  TokenSendAsset,
  TokenSendDetails,
} from "@/components/send/krc20-send/DetailsStep";
import { TokenConfirmView } from "@/components/send/krc20-send/ConfirmTokenOperationStep";
import { KRC20SendForm } from "@/components/send/krc20-send/Krc20Send";
import { Broadcasting } from "@/components/send/Broadcasting.tsx";
import { SuccessStatus } from "@/components/send/SuccessStatus.tsx";
import { FailStatus } from "@/components/send/FailStatus.tsx";
import zkasIcon from "@/assets/images/network-logos/zkas.svg";
import { validateTokenAmount } from "@/lib/decimalAmount";
import { formatZkasAmount, parseZkasAmount } from "@/lib/zkas/amount";
import { ZKasSubmissionUncertainError } from "@/lib/zkas/client";
import {
  getZKasPaymentRecord,
  getZKasPublicAccount,
  getZKasState,
  sendZKasPayment,
  type PublicZKasAccount,
} from "@/lib/zkas/popup-client";
import { ZKAS_SEND_WINDOW_REJECTED } from "@/lib/service/zkas-sender";
import { formatUsdAmount, openFullPage } from "@/lib/utils.ts";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import { useSettings } from "@/hooks/useSettings";
import useCurrencyValue from "@/hooks/useCurrencyValue.ts";
import useZKasPrice from "@/hooks/useZKasPrice";

type Step = "details" | "confirm" | "broadcast" | "success" | "fail";

const SYMBOL = "ZKAS";
const DECIMALS = 8;
// The popup send approves this fee ceiling; the dApp send lets the site set one.
const FEE_CEILING = "0.03";
const FEE_CEILING_SOMPI = 3_000_000n;
const FEE_INFO =
  "0.03 ZKAS is the fee ceiling, not a fixed charge. The signer refuses a payment whose actual fee is higher.";
const ZKAS_ADDRESS = /^zkas:[a-z0-9]{1,115}$/;

/**
 * ZKAS send on the shared token send screens (as KCC-20): details, confirm,
 * then the shared status pages. The steps live in state, so the popup's hash
 * stays #/zkas/send throughout.
 */
export default function ZKasSend() {
  const navigate = useNavigate();
  const { walletSettings } = useWalletManager();
  const [settings] = useSettings();
  const [step, setStep] = useState<Step>("details");
  const [account, setAccount] = useState<PublicZKasAccount>();
  const [balance, setBalance] = useState<bigint>();
  const [ready, setReady] = useState(false);
  // Why the details form is not shown yet: loading, syncing, a payment to review.
  const [notice, setNotice] = useState("");
  const [sent, setSent] = useState<{ recipient: string; amount: string }>();
  const [txid, setTxid] = useState<string>();
  const [failReason, setFailReason] = useState<string>();
  const [isConfirming, setIsConfirming] = useState(false);
  const uiGeneration = useRef(0);

  const form = useForm<KRC20SendForm>({
    defaultValues: {
      userInput: "",
      amount: "",
      priority: "medium",
      priorityFee: 0n,
    },
    mode: "onChange",
  });

  useEffect(() => {
    let active = true;
    uiGeneration.current += 1;
    setAccount(undefined);
    setBalance(undefined);
    setReady(false);
    setStep("details");
    setNotice("");
    form.reset();
    const load = async () => {
      try {
        const current = await getZKasPublicAccount();
        if (!active) return;
        setAccount(current);
        if (current.network !== "mainnet") {
          setNotice("The pinned ZKas signer cannot send on testnet.");
          return;
        }
        const state = await getZKasState(current);
        if (!active) return;
        setBalance(state.balanceSompi);
        if (!state.synced || state.missingHistory) {
          setNotice(
            "The ZKas daemon must finish syncing the full wallet history before sending.",
          );
          return;
        }
        const record = await getZKasPaymentRecord();
        if (!active) return;
        if (record && record.status !== "success") {
          setNotice(
            "A previous ZKas payment needs review. Return to ZKAS and check its history.",
          );
        } else {
          setReady(true);
        }
      } catch (cause) {
        if (active)
          setNotice(
            cause instanceof Error
              ? cause.message
              : "Unable to load ZKas payment state",
          );
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [
    walletSettings?.selectedWalletId,
    walletSettings?.selectedAccountIndex,
    settings?.networkId,
    settings?.zkasDaemonUrls,
  ]);

  const onClose = () => navigate("/dashboard");
  const goBack = () => navigate(-1);
  // Refused before a payment existed: only then is it safe to open Send again.
  // Open Send needs a new page, because this document's URL is what was refused.
  const windowRejectedActions = [
    { label: "Open Send", onClick: () => openFullPage("/zkas/send") },
    { label: "View history", onClick: () => navigate("/zkas-asset") },
  ];
  // ZKAS is pegged 1:1 to KAS: fiat at the KAS price, as Kcc20Send does.
  const { price } = useZKasPrice();
  const { amount: amountCurrency, code: amountCurrencyCode } = useCurrencyValue(
    Number(sent?.amount ?? 0) * price,
  );
  const { amount: feesCurrency, code: feesCurrencyCode } = useCurrencyValue(
    Number(FEE_CEILING) * price,
  );

  const asset: TokenSendAsset = {
    name: SYMBOL,
    logo: zkasIcon,
    chainLogo: zkasIcon,
    assetPicker: false,
    balance: balance === undefined ? 0 : Number(formatZkasAmount(balance)),
    balanceText: balance === undefined ? "0" : formatZkasAmount(balance),
    price,
    decimals: DECIMALS,
    // Leave room for the fee ceiling.
    maxAmount:
      balance !== undefined && balance > FEE_CEILING_SOMPI
        ? formatZkasAmount(balance - FEE_CEILING_SOMPI)
        : "0",
    validateAmount: (value) => {
      const verdict = validateTokenAmount(value, {
        decimals: DECIMALS,
        symbol: SYMBOL,
        spendable: balance ?? 0n,
      });
      if (verdict !== true) return verdict;
      // The send parses strictly (no ".5", "5.", "01"): refuse here, not after Confirm.
      try {
        parseZkasAmount(value ?? "");
        return true;
      } catch (cause) {
        return cause instanceof Error ? cause.message : "Invalid ZKAS amount";
      }
    },
    label: SYMBOL,
    recipient: {
      placeholder: "Enter ZKas address",
      validate: (value) => {
        const address = value.trim();
        if (!ZKAS_ADDRESS.test(address)) return "Enter a mainnet ZKas address";
        if (address === account?.address)
          return `You cannot send ${SYMBOL} to yourself`;
        return true;
      },
    },
    feeText: `Max ${FEE_CEILING} ${SYMBOL}`,
    feeInfo: FEE_INFO,
    onNext: ({ address, amount }) => {
      if (!ready || !account || !address || !amount) return;
      setSent({ recipient: address, amount: amount.trim() });
      setStep("confirm");
    },
  };

  const onConfirm = async () => {
    if (isConfirming || !ready || !account || !sent) return;
    const generation = uiGeneration.current;
    setIsConfirming(true);
    try {
      const result = await sendZKasPayment({
        to: sent.recipient,
        amount: sent.amount,
        maxFee: FEE_CEILING,
        expectedAccount: account,
      });
      if (uiGeneration.current !== generation) return;
      setTxid(result.txid);
      setStep("broadcast");
    } catch (cause) {
      if (uiGeneration.current !== generation) return;
      if (cause instanceof ZKasSubmissionUncertainError) {
        setFailReason(
          `The payment outcome is uncertain: the daemon may have broadcast it. Check ZKAS history before sending again.${
            cause.txid ? ` Possible transaction ID: ${cause.txid}` : ""
          }`,
        );
      } else {
        setFailReason(
          cause instanceof Error && cause.message
            ? cause.message
            : "ZKas payment failed",
        );
      }
      setStep("fail");
    } finally {
      setIsConfirming(false);
    }
  };

  return (
    <div className="relative flex h-full flex-col p-4 text-white">
      <FormProvider {...form}>
        {step === "details" &&
          (ready ? (
            <TokenSendDetails asset={asset} onBack={goBack} />
          ) : (
            <>
              <Header title="Send" onClose={onClose} onBack={goBack} />
              <p
                role="status"
                className="py-8 text-center text-sm text-daintree-400"
              >
                {notice || "Loading ZKas account..."}
              </p>
            </>
          ))}
        {step === "confirm" && sent && (
          <TokenConfirmView
            recipient={sent.recipient}
            sender={account?.address}
            tokenName={SYMBOL}
            chipLabel="ZKas"
            amount={sent.amount}
            amountFiat={formatUsdAmount(amountCurrency, amountCurrencyCode)}
            fee={`Max ${FEE_CEILING} ${SYMBOL}`}
            feeFiat={formatUsdAmount(feesCurrency, feesCurrencyCode)}
            feeTooltip={FEE_INFO}
            isConfirming={isConfirming}
            lockWhileConfirming
            onNext={onConfirm}
            // Hidden while the payment is prepared and submitted.
            onBack={isConfirming ? undefined : () => setStep("details")}
          />
        )}
        {step === "broadcast" && (
          <Broadcasting onSuccess={() => setStep("success")} />
        )}
        {step === "success" && (
          <SuccessStatus
            transactionIds={txid ? [txid] : undefined}
            token={{ name: SYMBOL }}
            // No ZKas explorer: the ID itself, to look up later.
            explorerTxLink={null}
            showTransactionIds
          />
        )}
        {step === "fail" && (
          <FailStatus
            reason={failReason}
            explorerTxLink={null}
            wrapReason
            actions={
              failReason === ZKAS_SEND_WINDOW_REJECTED
                ? windowRejectedActions
                : undefined
            }
          />
        )}
      </FormProvider>
    </div>
  );
}
