import { Info } from "lucide-react";
import coinsIcon from "@/assets/images/combine-graphic-compact.png";
import Button from "@/ui/general/Button";

export interface UtxoBannerProps {
  /** How many small UTXOs the combine would merge. */
  smallUtxoCount: number;
  onInfo?: () => void;
  onCombine?: () => void;
}

/** Home banner offering to combine small UTXOs. */
export default function UtxoBanner({
  smallUtxoCount,
  onInfo,
  onCombine,
}: UtxoBannerProps) {
  return (
    <div className="flex w-full items-center gap-2.5 rounded-xl border border-daintree-700 bg-daintree-800 p-3">
      <div className="relative size-8 shrink-0">
        <img
          alt=""
          src={coinsIcon}
          className="absolute -left-[5px] -top-[5px] size-[42px] max-w-none"
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-center gap-1.5">
          <p className="whitespace-nowrap text-sm font-semibold text-white">
            Lower your send fees
          </p>
          <button
            type="button"
            aria-label="What is a UTXO?"
            onClick={onInfo}
            className="shrink-0 text-daintree-400 hover:text-white"
          >
            <Info aria-hidden="true" className="size-3.5" />
          </button>
        </div>
        <p className="whitespace-nowrap text-xs text-daintree-400">
          Combine {smallUtxoCount} small UTXOs
        </p>
      </div>
      <Button variant="gray" size="sm" onClick={onCombine}>
        Combine
      </Button>
    </div>
  );
}
