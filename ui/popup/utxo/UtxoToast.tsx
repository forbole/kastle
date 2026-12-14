import { CircleAlert, CircleCheck, LoaderCircle, X } from "lucide-react";

export type UtxoToastVariant = "combining" | "combined" | "notCombined";

export interface UtxoToastProps {
  variant: UtxoToastVariant;
  /** Shown in the "Combined" message. */
  combinedCount?: number;
  /** "Combined": opens the transaction. */
  onViewTx?: () => void;
  /** "Not combined": dismisses the toast. */
  onClose?: () => void;
}

/** Status pill for the combine flow in the popup. */
export default function UtxoToast({
  variant,
  combinedCount = 48,
  onViewTx,
  onClose,
}: UtxoToastProps) {
  return (
    <div
      role="status"
      className="flex w-full items-center justify-center gap-2 self-start rounded-full bg-daintree-800 px-4 py-4"
    >
      {variant === "combining" && (
        <>
          <LoaderCircle
            aria-hidden="true"
            className="size-5 shrink-0 animate-spin text-daintree-400"
          />
          <p className="whitespace-nowrap text-sm font-semibold leading-6 text-white">
            Combining…
          </p>
        </>
      )}
      {variant === "combined" && (
        <>
          <CircleCheck
            aria-hidden="true"
            className="size-5 shrink-0 text-icy-blue-300"
          />
          <p className="whitespace-nowrap text-sm font-semibold leading-6 text-white">
            Combined {combinedCount} UTXOs into 1
          </p>
          <button
            type="button"
            onClick={onViewTx}
            className="whitespace-nowrap text-sm font-semibold text-icy-blue-400"
          >
            View TX
          </button>
        </>
      )}
      {variant === "notCombined" && (
        <>
          <CircleAlert
            aria-hidden="true"
            className="size-5 shrink-0 text-red-500"
          />
          <p className="whitespace-nowrap text-sm font-semibold leading-6 text-white">
            UTXOs not combined
          </p>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex size-[38px] shrink-0 items-center justify-center text-icy-blue-400 hover:text-white"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </>
      )}
    </div>
  );
}
