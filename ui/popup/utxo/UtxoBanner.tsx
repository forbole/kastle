import { Info } from "lucide-react";
import coinsIcon from "@/assets/images/combine-graphic-compact.png";
import Button from "@/ui/general/Button";

interface UtxoBannerCallbacks {
  /** Default: the info button. */
  onInfo?: () => void;
  /** Default: the Combine button. */
  onCombine?: () => void;
  /** Finished state: dismisses the banner. The Done button shows only when this is set. */
  onClose?: () => void;
}

export type UtxoBannerProps = UtxoBannerCallbacks &
  (
    | {
        state?: "default";
        /** How many small UTXOs the combine would merge. */
        smallUtxoCount: number;
        combinedCount?: undefined;
        resultCount?: undefined;
      }
    | {
        /** The finished state after a combine: "Send fees lowered", the count, and an optional Done button. */
        state: "done";
        /** How many UTXOs the combine merged. Required: there is no sample value. */
        combinedCount: number;
        /** How many UTXOs are left from them. More than 1 after several transactions. Default 1. */
        resultCount?: number;
        smallUtxoCount?: undefined;
      }
  );

const CONTAINER =
  "flex w-full items-center gap-2.5 rounded-xl border border-daintree-700 bg-daintree-800 p-3";

function CoinsGraphic() {
  return (
    <div className="relative size-8 shrink-0">
      <img
        alt=""
        src={coinsIcon}
        className="absolute -left-[5px] -top-[5px] size-[42px] max-w-none"
      />
    </div>
  );
}

/** Home banner offering to combine small UTXOs, and its finished state. */
export default function UtxoBanner(props: UtxoBannerProps) {
  if (props.state === "done")
    return (
      <div className={CONTAINER}>
        <CoinsGraphic />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="whitespace-nowrap text-sm font-semibold text-white">
            Send fees lowered
          </p>
          <p className="whitespace-nowrap text-xs text-daintree-400">
            {props.combinedCount} UTXOs combined into {props.resultCount ?? 1}
          </p>
        </div>
        {props.onClose && (
          <Button variant="gray" size="sm" onClick={props.onClose}>
            Done
          </Button>
        )}
      </div>
    );
  const { smallUtxoCount } = props;
  return (
    <div className={CONTAINER}>
      <CoinsGraphic />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-center gap-1.5">
          <p className="whitespace-nowrap text-sm font-semibold text-white">
            Lower your send fees
          </p>
          <button
            type="button"
            aria-label="What is a UTXO?"
            onClick={props.onInfo}
            // -m-2 p-2 grows the hit area from 14 px to 30 px; the icon stays 14 px.
            className="-m-2 shrink-0 p-2 text-daintree-400 hover:text-white"
          >
            <Info aria-hidden="true" className="size-3.5" />
          </button>
        </div>
        <p className="whitespace-nowrap text-xs text-daintree-400">
          Combine {smallUtxoCount} small{" "}
          {smallUtxoCount === 1 ? "UTXO" : "UTXOs"}
        </p>
      </div>
      <Button variant="gray" size="sm" onClick={props.onCombine}>
        Combine
      </Button>
    </div>
  );
}
