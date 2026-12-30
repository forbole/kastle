import { useFormContext } from "react-hook-form";
import { useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { formatToken } from "@/lib/utils.ts";
import kasIcon from "@/assets/images/network-logos/kaspa.svg";
import Header from "@/components/GeneralHeader.tsx";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import { PublicKey, sompiToKaspaString } from "@/wasm/core/kaspa";
import { twMerge } from "tailwind-merge";
import { useBoolean } from "usehooks-ts";
import { useTokenBalance } from "@/hooks/kasplex/useTokenBalance";
import { applyDecimal, buildCommitRevealScript } from "@/lib/krc20.ts";
import RecentAddresses from "@/components/send/RecentAddresses.tsx";
import spinner from "@/assets/images/spinner.svg";
import { useResolveRecipient } from "@/hooks/names/useResolveRecipient";
import { Tooltip } from "react-tooltip";
import PriorityFeeSelection from "@/components/send/PriorityFeeSelection.tsx";
import { useKasFeeEstimate } from "@/hooks/useKasFeeEstimate";
import usePriorityFeeEstimate from "@/hooks/usePriorityFeeEstimate.ts";
import useMempoolStatus from "@/hooks/useMempoolStatus.ts";
import "/node_modules/flag-icons/css/flag-icons.min.css";
import useCurrencyValue from "@/hooks/useCurrencyValue.ts";
import useKrc20Logo from "@/hooks/kasplex/useKrc20Logo";
import { useKrc20Prices } from "@/hooks/kasplex/useKrc20Prices";
import { useTokenInfo } from "@/hooks/kasplex/useTokenInfo";
import { KRC20SendForm } from "./Krc20Send";
import Layer2AssetImage from "@/components/Layer2AssetImage";
import useKaspaBalance from "@/hooks/wallet/useKaspaBalance";
import { priorityFeeFromEstimate } from "@/lib/kaspa";
import {
  formatMaxAmount,
  krc20Decimals,
  sanitizeDecimalInput,
  validateKrc20Amount,
} from "@/lib/decimalAmount";

// What the shared details form needs from a token; each token standard
// supplies its own (see useKrc20SendAsset).
export interface TokenSendAsset {
  // Shown upper-cased on the balance row and the asset button.
  name: string;
  logo?: string;
  balance: number;
  // Display-ready balance, for amounts a float would round; defaults to
  // formatToken(balance).
  balanceText?: string;
  // Fiat-converter input, in USD per token; 0 when unpriced.
  price: number;
  // Digits the amount input keeps after the point.
  decimals: number;
  // What Max fills in.
  maxAmount: string;
  validateAmount: (
    value: string | undefined,
  ) => string | true | Promise<string | true>;
  // The standard in "You cannot send KRC20 to yourself".
  label: string;
  // Sompi. Undefined when only the confirm step can know the fee.
  fee?: number;
  feeInfo: string;
  onNext: (form: KRC20SendForm) => void | Promise<void>;
  // A failure not tied to one field (e.g. the build); Next stays enabled to retry.
  nextError?: string;
  // A chain with its own addresses (ZKAS): this check replaces the Kaspa
  // address and name lookup, and no recent addresses are offered.
  recipient?: {
    placeholder: string;
    validate: (value: string) => string | true;
  };
  // The badge on the asset button; defaults to the Kaspa mark.
  chainLogo?: string;
  // false: the asset button does not open the Kaspa asset picker.
  assetPicker?: boolean;
  // The Fee row's value when it is neither estimated nor built (a ceiling).
  feeText?: string;
}

function useKrc20SendAsset(): TokenSendAsset {
  const { tick: ticker } = useParams<{ tick: string }>();
  const navigate = useNavigate();
  const { account } = useWalletManager();
  const { watch, setValue } = useFormContext<KRC20SendForm>();
  const { address, priority } = watch();
  const priorityFeeEstimate = usePriorityFeeEstimate();
  const scriptHex = useMemo(() => {
    const pubKeyHex = account?.publicKeys?.[0];
    if (!pubKeyHex || !ticker) return undefined;
    try {
      const script = buildCommitRevealScript(
        new PublicKey(pubKeyHex),
        "krc-20",
        {
          p: "krc-20",
          op: "transfer",
          tick: ticker,
          to: address ?? account?.address ?? "",
          amt: "1",
        },
      );
      return script.toString();
    } catch {
      return undefined;
    }
  }, [account?.publicKeys?.[0], ticker, address]);

  const { fee: commitFee } = useKasFeeEstimate();
  const { fee: revealFee } = useKasFeeEstimate(
    scriptHex ? { scriptsHexes: [scriptHex] } : undefined,
  );

  const { price } = useKrc20Prices(ticker);
  const tokenPrice = price ?? 0;

  const { logo } = useKrc20Logo(ticker);

  const { data: tokenBalanceResponse } = useTokenBalance(
    account?.address && ticker
      ? {
          tokenId: ticker,
          address: account.address,
        }
      : undefined,
  );
  const { data: tokenInfoResponse } = useTokenInfo(ticker);
  const tokenName = tokenInfoResponse?.result?.[0]?.name ?? ticker;

  const tokenBalance = tokenBalanceResponse?.result?.[0];
  const { toFloat } = applyDecimal(tokenBalance?.dec);
  const tokenBalanceFloat = toFloat(
    tokenBalance?.balance ? parseInt(tokenBalance.balance, 10) : 0,
  );
  const kasBalance = useKaspaBalance(account?.address) ?? 0;
  const currentBalance = tokenBalanceFloat;

  // Same scale Krc20Transfer converts the amount with (applyDecimal(dec)).
  const tokenDecimals = krc20Decimals(tokenBalance?.dec);

  const tokenAmountValidator = async (value: string | undefined) => {
    // Bigints at the token's scale against the raw balance: the float
    // currentBalance rounds past 2^53 and would reject an exact Max.
    const amountError = validateKrc20Amount(value, {
      decimals: tokenDecimals,
      symbol: (tokenName ?? "").toUpperCase(),
      balance: tokenBalance?.balance,
    });
    if (amountError !== true) return amountError;

    if (kasBalance * 1e8 < (commitFee ?? 0) + (revealFee ?? 0)) {
      return "Oh, you don't have enough KAS to cover the operation fees";
    }

    return true;
  };

  // Same derivation as the KAS send: only the excess over the feerate floor is
  // a priority fee. The whole-feerate formula showed the commit's own base fee
  // as "miner fees" (2× at the floor). This field only feeds the tooltip — the
  // transfer is broadcast at Krc20Fee.Transfer, not at this value.
  useEffect(() => {
    const next = priorityFeeFromEstimate(
      priorityFeeEstimate,
      priority,
      commitFee,
    );
    if (next !== undefined) setValue("priorityFee", next);
  }, [commitFee, priorityFeeEstimate, priority]);

  return {
    name: tokenName ?? "",
    logo,
    balance: currentBalance,
    price: tokenPrice,
    decimals: tokenDecimals,
    // From the raw integer balance: toFixed(8) on the float rounded a
    // 0-decimal or >8-decimal token.
    maxAmount: formatMaxAmount(tokenBalance?.balance, tokenDecimals),
    validateAmount: tokenAmountValidator,
    label: "KRC20",
    fee: (commitFee ?? 0) + (revealFee ?? 0),
    feeInfo: "KRC20 fees are handled automatically by Kastle.",
    onNext: ({ amount, address, domain }) =>
      navigate(
        {
          pathname: "/token-transfer",
        },
        {
          state: {
            ticker,
            amount,
            to: address,
            domain,
          },
        },
      ),
  };
}

/** A finite number's shortest decimal form, exact: 0.1 → 1/10, 1.5e-7 → 15/10^8. */
function exactDecimal(value: number): { units: bigint; scale: number } {
  const [mantissa, exponent = "0"] = String(Math.abs(value)).split("e");
  const [whole, fraction = ""] = mantissa.split(".");
  const scale = fraction.length - Number(exponent);
  const digits = whole + fraction + "0".repeat(Math.max(-scale, 0));
  const units = BigInt(digits);
  return { units: value < 0 ? -units : units, scale: Math.max(scale, 0) };
}

/**
 * `usd / price` tokens at `decimals` places, truncated, in integer math so no
 * floating-point residue reaches the amount: $0.10 at $1 is "0.1", never
 * "0.100000000000000006". Trailing zeros are trimmed. `price` must be non-zero.
 */
function fiatToTokenAmount(
  usd: number,
  price: number,
  decimals: number,
): string {
  const u = exactDecimal(usd);
  const p = exactDecimal(price);
  // usd * 10^decimals / price, both sides brought to integers.
  const base =
    (u.units * 10n ** BigInt(decimals + p.scale)) /
    (p.units * 10n ** BigInt(u.scale));
  const sign = base < 0n ? "-" : "";
  const digits = (base < 0n ? -base : base)
    .toString()
    .padStart(decimals + 1, "0");
  if (decimals === 0) return sign + digits;
  const fraction = digits.slice(-decimals).replace(/0+$/, "");
  return sign + digits.slice(0, -decimals) + (fraction ? `.${fraction}` : "");
}

export const DetailsStep = () => (
  <TokenSendDetails asset={useKrc20SendAsset()} />
);

export const TokenSendDetails = ({
  asset,
  onBack,
}: {
  asset: TokenSendAsset;
  // Defaults to the asset picker.
  onBack?: () => void;
}) => {
  const navigate = useNavigate();
  const { account } = useWalletManager();
  const { mempoolCongestionLevel } = useMempoolStatus();
  const resolveRecipient = useResolveRecipient();
  const resolutionSeq = useRef(0);
  const { value: isAddressFieldFocused, setValue: setAddressFieldFocused } =
    useBoolean(false);
  const [isNextPending, setNextPending] = useState(false);

  const {
    value: isRecentAddressShown,
    setFalse: hideRecentAddress,
    setTrue: showRecentAddress,
  } = useBoolean(false);

  const {
    register,
    watch,
    getValues,
    setValue,
    setError,
    trigger,
    formState: { isValid, errors, validatingFields },
  } = useFormContext<KRC20SendForm>();

  const { userInput, address, amount, domain, priorityFee } = watch();

  const tokenName = asset.name;
  const { amount: tokenCurrency, code: currencyCode } = useCurrencyValue(
    asset.price,
  );
  const currentBalance = asset.balance;

  const addressValidator = async (value: string | undefined) => {
    const genericErrorMessage = "Invalid Kaspa address or .kas domain";
    const selfSendMessage = `You cannot send ${asset.label} to yourself`;
    const seq = ++resolutionSeq.current;
    if (!value) return undefined;

    if (asset.recipient) {
      const verdict = asset.recipient.validate(value);
      setValue("domain", undefined);
      if (verdict !== true) {
        setValue("address", undefined);
        return verdict;
      }
      setValue("address", value.trim());
      return true;
    }

    if (value === account?.address) {
      return selfSendMessage;
    }

    try {
      const resolved = await resolveRecipient(value);
      // A newer keystroke superseded this lookup -- let that one own the form.
      if (seq !== resolutionSeq.current) return genericErrorMessage;

      if (!resolved.address) {
        setValue("address", undefined);
        setValue("domain", undefined);
        return resolved.fault ?? genericErrorMessage;
      }

      if (resolved.address === account?.address) {
        setValue("address", undefined);
        setValue("domain", undefined);
        return selfSendMessage;
      }

      setValue("address", resolved.address);
      setValue("domain", resolved.domain);
      if (resolved.domain) setError("userInput", { message: undefined });
      return true;
    } catch (error) {
      console.error(error);
      return genericErrorMessage;
    }
  };

  const selectMaxAmount = async () => {
    if (!currentBalance) {
      return;
    }

    setValue("amount", asset.maxAmount, {
      shouldValidate: true,
    });
  };

  // Only an async onNext (a build before confirm) shows a pending button.
  const navigateToNextStep = async () => {
    const pending = asset.onNext(getValues());
    if (!pending) return;
    setNextPending(true);
    try {
      await pending;
    } finally {
      setNextPending(false);
    }
  };

  // Update USD amount
  useEffect(() => {
    const amountNumber = parseFloat(amount ?? "0");

    if (!Number.isNaN(amountNumber)) {
      setValue("amountFiat", formatToken(amountNumber * tokenCurrency, 3));
    } else {
      setValue("amountFiat", undefined);
    }
  }, [amount, tokenCurrency]);

  // Handle recent address list visibility
  useEffect(() => {
    if (userInput === "" && isAddressFieldFocused) {
      showRecentAddress();
    } else if (userInput !== "") {
      hideRecentAddress();
    }
  }, [userInput, isAddressFieldFocused]);

  // Handle empty user input logic
  useEffect(() => {
    if (userInput === "") {
      setValue("domain", undefined, { shouldValidate: true });
      setValue("address", undefined, { shouldValidate: true });
    }
  }, [userInput]);

  useEffect(() => {
    trigger("userInput");
  }, []);

  const onClose = () => {
    navigate("/dashboard");
  };

  const toAssetSelectPage = () => {
    navigate("/asset-select");
  };

  return (
    <>
      <Header
        title="Send"
        onClose={onClose}
        onBack={onBack ?? toAssetSelectPage}
      />
      <div className="flex h-full flex-col gap-4">
        <div className="flex items-center justify-between">
          <label className="text-base font-medium">Send to ...</label>
          <i
            className="hn hn-lightbulb break-all text-[16px]"
            data-tooltip-id="info-tooltip"
          ></i>
          <Tooltip
            id="info-tooltip"
            style={{
              backgroundColor: "#374151",
              fontSize: "12px",
              fontWeight: 600,
              padding: "2px 8px",
            }}
            className="flex flex-col items-center"
          >
            <span>Check the address carefully.</span>
            <span>Transactions are irreversible, and</span>
            <span>mistakes can cause asset loss.</span>
          </Tooltip>
        </div>
        {/* Address input group */}
        <div className="relative">
          <textarea
            onFocus={() => setAddressFieldFocused(true)}
            {...register("userInput", {
              validate: addressValidator,
              onBlur: () => setAddressFieldFocused(false),
            })}
            className={twMerge(
              "no-scrollbar w-full resize-none rounded-lg border border-daintree-700 bg-daintree-800 px-4 py-3 pe-12 text-sm placeholder-daintree-200 ring-0 hover:placeholder-daintree-50 focus:border-daintree-700 focus:ring-0",
              errors.userInput &&
                "ring ring-red-500/25 focus:ring focus:ring-red-500/25",
            )}
            placeholder={
              asset.recipient?.placeholder ??
              "Enter Kaspa address, dotK or KNS domain name"
            }
          />

          <div className="pointer-events-none absolute end-0 top-10 flex h-16 items-center pe-3">
            {validatingFields.address && (
              <img
                alt="spinner"
                className="size-5 animate-spin"
                src={spinner}
              />
            )}
          </div>
          {domain && (
            <span className="inline-block break-all text-sm text-daintree-400">
              {address}
            </span>
          )}
          {errors.userInput && (
            <span className="inline-block text-sm text-red-500">
              {errors.userInput.message}
            </span>
          )}
          {!asset.recipient && (
            <RecentAddresses
              isShown={isRecentAddressShown}
              hideAddressSelect={hideRecentAddress}
            />
          )}
        </div>

        {/* Amount panel */}
        <div className="bg-white/1 relative flex flex-col gap-4 rounded-xl border border-daintree-700 p-4">
          <div className="flex items-center gap-3 text-sm">
            <span className="font-semibold">Balance</span>
            <span className="flex-grow">
              {asset.balanceText ?? formatToken(currentBalance)}{" "}
              {tokenName?.toUpperCase()}
            </span>
            <button
              className="inline-flex items-center gap-x-2 rounded border border-transparent bg-icy-blue-400 px-3 py-2 text-sm text-white disabled:pointer-events-none disabled:opacity-50"
              onClick={selectMaxAmount}
            >
              Max
            </button>
          </div>

          <div className="flex flex-col gap-4">
            <div className="flex rounded-lg bg-[#102831] text-daintree-400 shadow-sm">
              <button
                type="button"
                className={twMerge(
                  "inline-flex min-w-fit items-center gap-3 rounded-s-md border border-e-0 border-daintree-700 p-4 text-sm",
                  errors.amount
                    ? "border-e-0 border-[#EF4444] ring-[#EF4444] focus:border-[#EF4444] focus:ring-[#EF4444]"
                    : "border-daintree-700",
                  asset.assetPicker === false && "cursor-default",
                )}
                onClick={
                  asset.assetPicker === false ? undefined : toAssetSelectPage
                }
              >
                <Layer2AssetImage
                  tokenImage={asset.logo ?? kasIcon}
                  tokenImageSize={24}
                  chainImageSize={14}
                  chainImage={asset.chainLogo ?? kasIcon}
                  chainImageBottomPosition={-2}
                  chainImageRightPosition={-12}
                />
                {tokenName?.toUpperCase()}
              </button>
              <input
                {...register("amount", {
                  required: true,
                  validate: asset.validateAmount,
                  // Clamp the fraction to the token's decimals. The form
                  // value is the field's string; nothing reads it as a number.
                  onChange: (event) => {
                    const typed = event.target.value;
                    const clamped = sanitizeDecimalInput(typed, asset.decimals);
                    if (clamped !== typed) {
                      event.target.value = clamped;
                      setValue("amount", clamped, { shouldValidate: true });
                    }
                  },
                })}
                // Text, not number: a number input hands back floats ("2e-8")
                // and cannot hold a token's full precision.
                type="text"
                inputMode="decimal"
                autoComplete="off"
                className={twMerge(
                  "block w-full rounded-e-lg bg-[#102831] px-4 py-3 pe-11 text-sm shadow-sm focus:z-10 disabled:pointer-events-none disabled:opacity-50 sm:p-5 [&::-webkit-inner-spin-button]:m-0 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
                  errors.amount
                    ? "border-[#EF4444] border-l-daintree-700 ring-0 ring-[#EF4444] focus:border-[#EF4444] focus:border-l-daintree-700 focus:ring-0 focus:ring-[#EF4444]"
                    : "border-daintree-700",
                )}
                style={{ MozAppearance: "textfield" }}
              />
            </div>

            <div className="flex rounded-lg bg-[#102831] text-daintree-400 shadow-sm">
              <span
                className={twMerge(
                  "inline-flex min-w-fit items-center gap-2 rounded-s-md border border-e-0 border-daintree-700 px-4 text-sm",
                  errors.amount
                    ? "border-e-0 border-[#EF4444] ring-[#EF4444] focus:border-[#EF4444] focus:ring-[#EF4444]"
                    : "border-daintree-700",
                )}
              >
                <span
                  className={twMerge(
                    `fi fi-${currencyCode.slice(0, 2).toLocaleLowerCase()} fis rounded-full`,
                  )}
                ></span>
                {currencyCode}
              </span>
              <input
                {...register("amountFiat", {
                  onChange: async (event) => {
                    const amountUsdNumber = parseFloat(
                      event.target.value ?? "0",
                    );

                    if (
                      Number.isFinite(amountUsdNumber) &&
                      Number.isFinite(tokenCurrency) &&
                      tokenCurrency !== 0
                    ) {
                      // At the token's own scale: more fraction digits than
                      // it has fail decimalsError and keep Next disabled.
                      setValue(
                        "amount",
                        fiatToTokenAmount(
                          amountUsdNumber,
                          tokenCurrency,
                          Math.min(
                            Math.max(Math.trunc(asset.decimals) || 0, 0),
                            100,
                          ),
                        ),
                      );

                      await trigger("amount");
                    }
                  },
                })}
                type="text"
                className={twMerge(
                  "focus:borderblue-500/25 focus:ringblue-500/25 block w-full rounded-e-lg border-daintree-700 bg-[#102831] px-3 py-2 pe-11 text-sm shadow-sm focus:z-10 disabled:pointer-events-none disabled:opacity-50",
                  errors.amount
                    ? "border-[#EF4444] border-l-daintree-700 ring-0 ring-[#EF4444] focus:border-[#EF4444] focus:border-l-daintree-700 focus:ring-0 focus:ring-[#EF4444]"
                    : "border-daintree-700",
                )}
              />
            </div>
          </div>

          {/* Error */}
          {errors.amount && errors.amount?.message !== "" && (
            <span className="text-sm text-red-500">
              {errors.amount?.message ?? "Oh, you don’t have enough funds"}
            </span>
          )}
        </div>

        {/* Fee segment */}
        <div className="flex items-center justify-between gap-2 text-sm">
          <button className="relative flex cursor-default items-center gap-2">
            {mempoolCongestionLevel === "medium" && (
              <span className="absolute -end-1 top-0 -me-1.5 -mt-1.5 flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#E9B306] opacity-75"></span>
                <span className="relative inline-flex size-2 rounded-full bg-[#E9B306]"></span>
              </span>
            )}
            {mempoolCongestionLevel === "high" && (
              <span className="absolute -end-1 top-0 -me-1.5 -mt-1.5 flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#EF4444] opacity-75"></span>
                <span className="relative inline-flex size-2 rounded-full bg-[#EF4444]"></span>
              </span>
            )}
            <span>Fee</span>
            <i
              className="hn hn-cog text-[16px] text-[#4B5563]"
              data-tooltip-id="fee-tooltip"
              data-tooltip-content={asset.feeInfo}
            ></i>
            {/* Starts at the icon and runs right, above the row: centered on
                an icon this close to the left edge it has no room, and the
                library would move it to the right, over the fee amount. */}
            <Tooltip
              id="fee-tooltip"
              place="top-start"
              className="max-w-64"
              style={{
                backgroundColor: "#374151",
                fontSize: "12px",
                fontWeight: 600,
                padding: "2px 8px",
              }}
            />
          </button>
          {asset.fee !== undefined ? (
            <div className="flex items-center gap-2">
              <Tooltip
                id="fee-estimation-tooltip"
                style={{
                  backgroundColor: "#374151",
                  fontSize: "12px",
                  fontWeight: 600,
                  padding: "2px 8px",
                }}
              />
              <i
                className="hn hn-info-circle text-[16px]"
                data-tooltip-id="fee-estimation-tooltip"
                data-tooltip-content={`${sompiToKaspaString(priorityFee)} KAS for miner fees.`}
              ></i>

              <span>Estimated</span>
              <span>{formatToken(asset.fee / 1e8, 3)} KAS</span>
            </div>
          ) : (
            <span>{asset.feeText ?? "Calculated on confirm"}</span>
          )}
        </div>

        <div className="mt-auto">
          {asset.nextError && (
            <p className="mb-2 text-center text-sm text-red-500">
              {asset.nextError}
            </p>
          )}
          <button
            disabled={!isValid || !!errors.amount || !address || isNextPending}
            onClick={navigateToNextStep}
            className="mt-auto w-full rounded-full bg-icy-blue-400 py-4 text-base font-medium text-white transition-colors hover:bg-icy-blue-600 disabled:bg-daintree-800 disabled:text-[#4B5563]"
          >
            {isNextPending ? (
              <div
                className="inline-block size-5 animate-spin self-center rounded-full border-[3px] border-current border-t-[#A2F5FF] text-icy-blue-600"
                role="status"
                aria-label="loading"
              />
            ) : (
              "Next"
            )}
          </button>
        </div>
      </div>

      <PriorityFeeSelection
        isPriorityFeeSelectionOpen={false}
        closePriorityFeeSelection={() => {}}
      />
    </>
  );
};
