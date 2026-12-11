import { ExternalLink } from "lucide-react";

export interface UtxoTabCardProps {
  utxoCount: number;
  /** Total as shown, e.g. "321,154.20 KAS". */
  totalLabel: string;
  /** Opens the full-tab UTXO list. Not shown when there are no UTXOs. */
  onOpen?: () => void;
}

/**
 * Summary card on the Home UTXO tab. The count picks the state:
 * 0 = no UTXOs yet, 1 = nothing to combine, 2+ = pick in a full tab.
 */
export default function UtxoTabCard({
  utxoCount,
  totalLabel,
  onOpen,
}: UtxoTabCardProps) {
  const isEmpty = utxoCount === 0;
  const title = isEmpty
    ? "No UTXOs yet"
    : `${utxoCount === 1 ? "1 UTXO" : `${utxoCount} UTXOs`} · ${totalLabel}`;
  const hint = isEmpty
    ? "Receive KAS to see your UTXOs here."
    : utxoCount === 1
      ? "Nothing to combine"
      : "Pick which to combine in a full tab";

  return (
    <div className="flex w-full items-center gap-3 rounded-xl border border-daintree-700 bg-white/5 px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="whitespace-nowrap text-sm font-semibold text-white">
          {title}
        </p>
        <p className="text-xs text-daintree-400">{hint}</p>
      </div>
      {!isEmpty && (
        <button
          type="button"
          onClick={onOpen}
          className="flex shrink-0 items-center gap-1.5 text-sm font-semibold text-icy-blue-400"
        >
          Open
          <ExternalLink aria-hidden="true" className="size-4" />
        </button>
      )}
    </div>
  );
}
