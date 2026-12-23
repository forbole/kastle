import { ChevronDown } from "lucide-react";
import Button from "@/ui/general/Button";
import PageHeader from "@/ui/general/PageHeader";
import UtxoCombineSummary, {
  combiningText,
  ledgerNoteText,
  type UtxoCombineProgress,
  type UtxoCombineSummaryProps,
  type UtxoLedgerNote,
} from "@/ui/general/UtxoCombineSummary";

export interface CombineReviewPageProps extends UtxoCombineSummaryProps {
  /** How many coins are being combined; shown under the title. */
  selectedCount: number;
  /** How many UTXOs are left from them. More than 1 when the combine is split into several transactions. Default 1. */
  resultCount?: number;
  /** The combine comes from the small-UTXO banner: the subtitle says "small UTXOs". */
  isSmallOnly?: boolean;
  /** Set for Ledger wallets: adds the approvals line above the button. */
  ledger?: UtxoLedgerNote;
  /** "loading" is the Combining… busy state: the button is disabled so it cannot be pressed twice. */
  state?: "ready" | "loading";
  /** While loading, several transactions read "Combining (1/3)…". Leave it out for one transaction. */
  progress?: UtxoCombineProgress;
  onBack?: () => void;
  onClose?: () => void;
  onRawDetails?: () => void;
  onCombine?: () => void;
}

/** Popup review of a combine, built like Send > Confirm. Pure UI. */
export default function CombineReviewPage({
  selectedCount,
  resultCount = 1,
  isSmallOnly = false,
  ledger,
  state = "ready",
  progress,
  onBack,
  onClose,
  onRawDetails,
  onCombine,
  ...summary
}: CombineReviewPageProps) {
  const isLoading = state === "loading";
  return (
    <div className="flex h-full w-full flex-col bg-icy-blue-950">
      <PageHeader
        title="Combine UTXOs"
        subtitle={`${selectedCount}${isSmallOnly ? " small" : ""} UTXOs into ${resultCount}`}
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
        {ledger && (
          <p className="text-xs font-semibold text-teal-500">
            {ledgerNoteText(ledger)}
          </p>
        )}
        <Button
          size="lg"
          loading={isLoading}
          loadingLabel={combiningText(progress)}
          onClick={onCombine}
        >
          Combine
        </Button>
        {/* Always mounted so screen readers announce the busy state. */}
        <p role="status" className="sr-only">
          {isLoading ? combiningText(progress) : ""}
        </p>
      </div>
    </div>
  );
}
