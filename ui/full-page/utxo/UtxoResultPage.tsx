import { Copy, ExternalLink } from "lucide-react";
import successImage from "@/assets/images/success.png";
import failImage from "@/assets/images/fail.png";
import Button from "@/ui/general/Button";
import PageHeader from "@/ui/general/PageHeader";
import UtxoPageFrame from "@/ui/full-page/utxo/UtxoPageFrame";

export interface UtxoResultPageProps {
  variant: "success" | "error";
  /** Success message: "Combined N UTXOs into 1". */
  combinedCount?: number;
  /** Success: opens the transaction in the explorer. */
  onViewTx?: () => void;
  /** Error: copies the log for support. */
  onCopyLogs?: () => void;
  /** Error: runs the combine again. */
  onRetry?: () => void;
  onBack?: () => void;
}

/** End page of the combine flow. Same layout as the Deploy & Mint result. */
export default function UtxoResultPage({
  variant,
  combinedCount = 3,
  onViewTx,
  onCopyLogs,
  onRetry,
  onBack,
}: UtxoResultPageProps) {
  const isSuccess = variant === "success";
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
            {isSuccess
              ? `Combined ${combinedCount} UTXOs into 1`
              : "Your KAS is still in this wallet."}
          </p>
          <button
            type="button"
            onClick={isSuccess ? onViewTx : onCopyLogs}
            className="flex items-center gap-2 px-3 py-2.5 text-[15px] font-semibold text-icy-blue-400"
          >
            {isSuccess ? "View in explorer" : "Copy logs"}
            {isSuccess ? (
              <ExternalLink aria-hidden="true" className="size-3.5" />
            ) : (
              <Copy aria-hidden="true" className="size-3.5" />
            )}
          </button>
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
        {isSuccess ? (
          <Button size="lg" onClick={onBack}>
            Back to extension
          </Button>
        ) : (
          <Button size="lg" onClick={onRetry}>
            Try again
          </Button>
        )}
      </div>
    </UtxoPageFrame>
  );
}
