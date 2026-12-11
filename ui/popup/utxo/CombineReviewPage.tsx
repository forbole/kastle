import { ChevronDown } from "lucide-react";
import Button from "@/ui/general/Button";
import PageHeader from "@/ui/general/PageHeader";
import UtxoCombineSummary, {
  type UtxoCombineSummaryProps,
} from "@/ui/general/UtxoCombineSummary";

export interface CombineReviewPageProps extends UtxoCombineSummaryProps {
  /** How many coins are being combined; shown under the title. */
  selectedCount: number;
  /** The combine comes from the small-UTXO banner: the subtitle reads "N small UTXOs into 1". */
  isSmallOnly?: boolean;
  /** Ledger wallets add the approvals line above the button. */
  isLedger?: boolean;
  onBack?: () => void;
  onClose?: () => void;
  onRawDetails?: () => void;
  onCombine?: () => void;
}

/** Popup review of a combine, built like Send > Confirm. Pure UI. */
export default function CombineReviewPage({
  selectedCount,
  isSmallOnly = false,
  isLedger = false,
  onBack,
  onClose,
  onRawDetails,
  onCombine,
  ...summary
}: CombineReviewPageProps) {
  return (
    <div className="flex h-full w-full flex-col bg-icy-blue-950">
      <PageHeader
        title="Combine UTXOs"
        subtitle={`${selectedCount}${isSmallOnly ? " small" : ""} UTXOs into 1`}
        showBack
        showClose
        onBack={onBack}
        onClose={onClose}
      />
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4">
        <UtxoCombineSummary {...summary} />
        <button
          type="button"
          onClick={onRawDetails}
          className="flex w-full items-center justify-between px-4 pt-1 text-sm font-medium text-daintree-400"
        >
          Raw Details
          <ChevronDown aria-hidden="true" className="size-4" />
        </button>
      </div>
      <div className="flex flex-col items-center gap-3 px-4 py-6">
        {isLedger && (
          <p className="text-xs font-semibold text-teal-500">
            1 transaction · 1 approval on your Ledger
          </p>
        )}
        <Button size="lg" onClick={onCombine}>
          Combine
        </Button>
      </div>
    </div>
  );
}
