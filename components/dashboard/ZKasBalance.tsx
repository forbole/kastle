import { useNavigate } from "react-router-dom";
import ZKasPaymentNotice from "@/components/zkas/ZKasPaymentNotice";

/**
 * The shielded ZKAS balance and the line under it: the account status,
 * Refresh while it is not final, and the payment-recovery notice. ZKAS has no
 * price source, so there is no fiat value and no 24h performance.
 */
export default function ZKasBalance({
  hidden,
  balance,
  message,
  ready,
  loading,
  notice,
  onRefresh,
}: {
  hidden: boolean;
  /** Formatted ZKAS amount; undefined until the state loads. */
  balance?: string;
  message: string;
  ready: boolean;
  loading: boolean;
  /** Shown with Review, which opens the recovery on the ZKAS detail. */
  notice: string;
  onRefresh: () => void;
}) {
  const navigate = useNavigate();
  return (
    <>
      <div className="relative flex items-center">
        <span className="text-center text-4xl font-semibold text-white">
          {hidden
            ? "***** ZKAS"
            : balance === undefined
              ? "—"
              : `${balance} ZKAS`}
        </span>
      </div>

      <div className="flex min-h-[44px] flex-col items-center gap-2 pt-2 text-center text-sm">
        <p
          role="status"
          data-testid="zkas-status"
          className="text-daintree-400"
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
