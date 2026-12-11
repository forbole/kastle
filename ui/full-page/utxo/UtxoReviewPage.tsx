import { useState } from "react";
import Button from "@/ui/general/Button";
import PageHeader from "@/ui/general/PageHeader";
import UtxoCombineSummary, {
  type UtxoCombineSummaryProps,
} from "@/ui/general/UtxoCombineSummary";
import UtxoPageFrame from "@/ui/full-page/utxo/UtxoPageFrame";
import UtxoRawDetails, {
  type UtxoRawDetailsData,
} from "@/ui/full-page/utxo/UtxoRawDetails";

export interface UtxoReviewPageProps extends UtxoCombineSummaryProps {
  /** How many coins are being combined; shown under the title. */
  selectedCount: number;
  rawDetails: UtxoRawDetailsData;
  /** Starts with Raw Details open. */
  isRawDetailsInitiallyOpen?: boolean;
  /** Ledger wallets add the approvals line above the button. */
  isLedger?: boolean;
  /** "loading" is the Combining… busy state: the button is disabled. */
  state?: "ready" | "loading";
  onBack?: () => void;
  onClose?: () => void;
  onCombine?: () => void;
  onCopyRaw?: () => void;
}

/** Full-tab review of a combine. Pure UI: figures come in as props. */
export default function UtxoReviewPage({
  selectedCount,
  rawDetails,
  isRawDetailsInitiallyOpen = false,
  isLedger = false,
  state = "ready",
  onBack,
  onClose,
  onCombine,
  onCopyRaw,
  ...summary
}: UtxoReviewPageProps) {
  const [isRawOpen, setIsRawOpen] = useState(isRawDetailsInitiallyOpen);
  const isLoading = state === "loading";

  return (
    <UtxoPageFrame>
      <PageHeader
        title="Combine UTXOs"
        subtitle={`${selectedCount} UTXOs into 1`}
        showBack
        showClose
        onBack={onBack}
        onClose={onClose}
        paddingX="px-8"
        paddingBottom="pb-4"
      />
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-10 pb-6">
        <UtxoCombineSummary {...summary} />
        <UtxoRawDetails
          isOpen={isRawOpen}
          details={rawDetails}
          onToggle={() => setIsRawOpen((v) => !v)}
          onCopy={onCopyRaw}
        />
      </div>
      <div className="flex flex-col items-center gap-3 px-10 py-6">
        {isLedger && (
          <p className="text-xs font-semibold text-teal-500">
            1 transaction · 1 approval on your Ledger
          </p>
        )}
        <Button size="lg" disabled={isLoading} onClick={onCombine}>
          {isLoading ? "Combining…" : "Combine"}
        </Button>
      </div>
    </UtxoPageFrame>
  );
}
