import { useEffect, useRef, useState } from "react";
import { Check, ExternalLink } from "lucide-react";
import successImage from "@/assets/images/success.png";
import failImage from "@/assets/images/fail.png";
import Button from "@/ui/general/Button";
import PageHeader from "@/ui/general/PageHeader";
import UtxoPageFrame from "@/ui/full-page/utxo/UtxoPageFrame";

interface UtxoResultCallbacks {
  /** Success: opens the transaction in the explorer. */
  onViewTx?: () => void;
  /** Error: runs the combine again. */
  onRetry?: () => void;
  /** Error: when set, a "Copy logs" text button shows under the message. */
  onCopyLogs?: () => void;
  onBack?: () => void;
}

export type UtxoResultPageProps = UtxoResultCallbacks &
  (
    | {
        variant: "success";
        /** Success message: "Combined N UTXOs into `resultCount`". Required: there is no sample value. */
        combinedCount: number;
        /** How many UTXOs are left from them. More than 1 after several transactions. Default 1. */
        resultCount?: number;
      }
    | {
        variant: "error";
        combinedCount?: undefined;
        resultCount?: undefined;
      }
  );

/** "Copy logs" reads "Copied" with a tick for 2 s after a click, like the copy button in Raw Details. */
function CopyLogsButton({ onCopy }: { onCopy: () => void }) {
  const [isCopied, setIsCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          onCopy();
          setIsCopied(true);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => setIsCopied(false), 2000);
        }}
        className="flex min-h-[44px] items-center justify-center gap-2 text-sm font-semibold text-icy-blue-400"
      >
        {isCopied && <Check aria-hidden="true" className="size-4" />}
        {isCopied ? "Copied" : "Copy logs"}
      </button>
      {/* Always mounted with the button so the copy feedback is announced. */}
      <span role="status" className="sr-only">
        {isCopied ? "Copied" : ""}
      </span>
    </>
  );
}

/** End page of the combine flow. Same layout as the Deploy & Mint result. */
export default function UtxoResultPage(props: UtxoResultPageProps) {
  const { onBack } = props;
  const isSuccess = props.variant === "success";
  return (
    <UtxoPageFrame heightClass="h-[608px]">
      <PageHeader
        title={isSuccess ? "UTXOs combined" : "Combine UTXOs"}
        showBack={false}
        paddingBottom="pb-4"
      />
      <div className="flex flex-1 flex-col items-center gap-4 px-4 pt-16">
        <img
          alt=""
          src={isSuccess ? successImage : failImage}
          className="h-[120px] object-contain"
        />
        <div className="flex flex-col items-center gap-2 px-2">
          <p
            className={`text-xl font-semibold ${
              isSuccess ? "text-teal-500" : "text-red-500"
            }`}
          >
            {isSuccess ? "Success" : "UTXOs not combined"}
          </p>
          <p className="text-sm text-daintree-400">
            {props.variant === "success"
              ? `Combined ${props.combinedCount} UTXOs into ${props.resultCount ?? 1}`
              : "Your KAS is still in this wallet."}
          </p>
          {props.variant === "success" && (
            <button
              type="button"
              onClick={props.onViewTx}
              className="flex items-center gap-2 px-3 py-2.5 text-[15px] font-semibold text-icy-blue-400"
            >
              View in explorer
              <ExternalLink aria-hidden="true" className="size-3.5" />
            </button>
          )}
          {props.variant === "error" && props.onCopyLogs && (
            <CopyLogsButton onCopy={props.onCopyLogs} />
          )}
        </div>
      </div>
      <div className="flex items-center gap-3 px-10 pb-6 pt-6">
        {!isSuccess && (
          <button
            type="button"
            onClick={onBack}
            className="shrink-0 px-5 text-[15px] font-semibold text-daintree-400"
          >
            Back to extension
          </button>
        )}
        {props.variant === "success" ? (
          <Button size="lg" onClick={onBack}>
            Back to extension
          </Button>
        ) : (
          <Button size="lg" onClick={props.onRetry}>
            Try again
          </Button>
        )}
      </div>
    </UtxoPageFrame>
  );
}
