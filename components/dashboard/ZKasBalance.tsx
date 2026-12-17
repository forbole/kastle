import { useNavigate } from "react-router-dom";
import ZKasPaymentNotice from "@/components/zkas/ZKasPaymentNotice";
import {
  BalanceSkeleton,
  PerformanceLine,
} from "@/components/dashboard/KaspaBalance";
import { formatHoldingUsd, symbolForCurrencyCode } from "@/lib/utils.ts";
import { zkasToFloat } from "@/lib/zkas/amount";
import { performanceOf } from "@/lib/performance";
import useZKasPrice from "@/hooks/useZKasPrice";
import useCurrencyValue from "@/hooks/useCurrencyValue.ts";

/**
 * The ZKAS balance in the selected currency (ZKAS is pegged 1:1 to KAS) and
 * the line under it: the 24h performance as on Kaspa, then the account status
 * (screen-reader only once final), Refresh while it is not final, and the
 * payment-recovery notice. Only the global KAS price is read: no Kaspa account
 * hook, so a spending-seed wallet's `zkas:` address never reaches one.
 */
export default function ZKasBalance({
  hidden,
  balanceSompi,
  message,
  ready,
  loading,
  notice,
  onRefresh,
}: {
  hidden: boolean;
  /** The shielded balance; undefined until the state loads. */
  balanceSompi?: bigint;
  message: string;
  ready: boolean;
  loading: boolean;
  /** Shown with Review, which opens the recovery on the ZKAS detail. */
  notice: string;
  onRefresh: () => void;
}) {
  const navigate = useNavigate();
  const { price, lastDayPrice } = useZKasPrice();
  const zkas = balanceSompi === undefined ? 0 : zkasToFloat(balanceSompi);
  const { amount, code: currencyCode } = useCurrencyValue(zkas * price);
  const { performance, performanceInPercent } = performanceOf(
    zkas * price,
    zkas * lastDayPrice,
  );

  return (
    <>
      {balanceSompi === undefined && loading ? (
        BalanceSkeleton
      ) : (
        <div className="relative flex items-center">
          <span className="text-center text-4xl font-semibold text-white">
            {balanceSompi === undefined
              ? "—"
              : hidden
                ? `${symbolForCurrencyCode(currencyCode)}*****`
                : formatHoldingUsd(amount, currencyCode)}
          </span>
        </div>
      )}

      <div className="flex min-h-[44px] flex-col items-center gap-2 pt-2 text-center text-sm">
        {!hidden && balanceSompi !== undefined && (
          <PerformanceLine
            performance={performance}
            performanceInPercent={performanceInPercent}
            currencyCode={currencyCode}
          />
        )}
        <p
          role="status"
          data-testid="zkas-status"
          className={ready ? "sr-only" : "text-daintree-400"}
        >
          {message}
        </p>
        {!ready && (
          <button
            type="button"
            disabled={loading}
            onClick={onRefresh}
            className="font-semibold text-icy-blue-400 disabled:opacity-40"
          >
            Refresh
          </button>
        )}
        {notice && (
          <ZKasPaymentNotice
            notice={notice}
            actionLabel="Review"
            onAction={() => navigate("/zkas-asset")}
          />
        )}
      </div>
    </>
  );
}
