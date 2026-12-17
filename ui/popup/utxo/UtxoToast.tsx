import { CircleAlert, CircleCheck, LoaderCircle, X } from "lucide-react";

export type UtxoToastVariant = "combining" | "combined" | "notCombined";

interface UtxoToastCallbacks {
  /** "Combined": opens the transaction. */
  onViewTx?: () => void;
  /** "Not combined": dismisses the toast. */
  onClose?: () => void;
}

export type UtxoToastProps = UtxoToastCallbacks &
  (
    | {
        variant: "combined";
        /** Shown in the message. Required: there is no sample value. */
        combinedCount: number;
        /** How many UTXOs are left from them. More than 1 after several transactions. Default 1. */
        resultCount?: number;
      }
    | {
        variant: "combining";
        combinedCount?: undefined;
        resultCount?: undefined;
      }
    | {
        variant: "notCombined";
        combinedCount?: undefined;
        resultCount?: undefined;
      }
  );

/** Status pill for the combine flow in the popup. The failure variant is an alert. */
export default function UtxoToast(props: UtxoToastProps) {
  return (
    <div
      role={props.variant === "notCombined" ? "alert" : "status"}
      className="inline-flex w-fit items-center gap-2 self-start rounded-full bg-daintree-800 px-4 py-4"
    >
      {props.variant === "combining" && (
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
      {props.variant === "combined" && (
        <>
          <CircleCheck
            aria-hidden="true"
            className="size-5 shrink-0 text-icy-blue-300"
          />
          <p className="whitespace-nowrap text-sm font-semibold leading-6 text-white">
            Combined {props.combinedCount} UTXOs into {props.resultCount ?? 1}
          </p>
          <button
            type="button"
            onClick={props.onViewTx}
            className="whitespace-nowrap text-sm font-semibold text-icy-blue-400"
          >
            View TX
          </button>
        </>
      )}
      {props.variant === "notCombined" && (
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
            onClick={props.onClose}
            className="flex size-[38px] shrink-0 items-center justify-center text-icy-blue-400 hover:text-white"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </>
      )}
    </div>
  );
}
