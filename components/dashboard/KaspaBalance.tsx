import { twMerge } from "tailwind-merge";
import {
  formatCurrency,
  formatHoldingUsd,
  symbolForCurrencyCode,
} from "@/lib/utils.ts";
import useTotalBalance from "@/hooks/kasplex/useTotalBalance";
import useCurrencyValue from "@/hooks/useCurrencyValue.ts";
import usePortfolioPerformance from "@/hooks/usePortfolioPerformance";
import { useSettings } from "@/hooks/useSettings";
import HoverTooltip from "@/components/HoverTooltip";

export const BalanceSkeleton = (
  <div className="mx-auto h-[54px] w-[160px] animate-pulse self-center rounded-xl bg-daintree-700" />
);

/**
 * The Kaspa total and its 24h performance. Its hooks read the selected
 * account's address, so it mounts only for a Kaspa account.
 */
export default function KaspaBalance() {
  const [settings] = useSettings();
  const totalBalance = useTotalBalance();
  const { amount: totalBalanceCurrency, code: currencyCode } =
    useCurrencyValue(totalBalance);

  const showBalance = !settings?.hideBalances;
  const totalBalanceFormatted = formatHoldingUsd(
    totalBalanceCurrency,
    currencyCode,
  );

  const { performance, performanceInPercent } = usePortfolioPerformance();

  return (
    <>
      {totalBalanceFormatted === undefined ? (
        BalanceSkeleton
      ) : (
        <div className="relative flex items-center">
          <span className="text-center text-4xl font-semibold text-white">
            {showBalance
              ? totalBalanceFormatted
              : `${symbolForCurrencyCode(currencyCode)}*****`}
          </span>
        </div>
      )}

      {/* Performance */}
      <div className="min-h-[44px] pt-2">
        {showBalance && (
          <PerformanceLine
            performance={performance}
            performanceInPercent={performanceInPercent}
            currencyCode={currencyCode}
          />
        )}
      </div>
    </>
  );
}

/** What KaspaBalance shows while the total loads, for a Kaspa account still loading. */
export function KaspaBalancePending() {
  return (
    <>
      {BalanceSkeleton}
      <div className="min-h-[44px] pt-2" />
    </>
  );
}

/**
 * The 24h performance line under a balance headline: the change in the
 * selected currency and its percent, with the classic tooltip.
 */
export function PerformanceLine({
  performance,
  performanceInPercent,
  currencyCode,
}: {
  performance: number;
  performanceInPercent: string;
  currencyCode: string;
}) {
  return (
    <HoverTooltip
      id="performance"
      text={"Your wallet’s total value change over the past 24 hours."}
      tooltipWidth="292px"
      place="bottom"
      style={{
        fontSize: "14px",
        lineBreak: "normal",
        textAlign: "center",
      }}
    >
      <div
        className={twMerge(
          "flex items-center gap-2 text-sm font-medium",
          performance < 0 ? "text-[#EF4444]" : "text-[#14B8A6]",
        )}
      >
        <span className="min-w-[60px] text-right">
          {performance >= 0 ? "+" : "-"}{" "}
          {formatCurrency(Math.abs(performance), currencyCode)}{" "}
        </span>
        <span
          className={twMerge(
            "min-w-[60px] rounded-md px-1.5 py-1",
            performance < 0 ? "bg-[#991B1B4D]/30" : "bg-[#115E594D]/30",
          )}
        >
          {performance >= 0 && "+"}
          {performanceInPercent}%
        </span>
      </div>
    </HoverTooltip>
  );
}
