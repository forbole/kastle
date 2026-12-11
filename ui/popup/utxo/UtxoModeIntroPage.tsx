import { ArrowRight, Info } from "lucide-react";
import Button from "@/ui/general/Button";
import kaspaLogo from "@/assets/images/network-logos/kaspa.svg";

export interface UtxoModeIntroPageProps {
  /** "What is a UTXO?" link. */
  onLearnMore?: () => void;
  /** Primary "View UTXOs". */
  onContinue?: () => void;
  /** Secondary "Close". */
  onSecondary?: () => void;
}

/** Shown once after UTXO mode is turned on. The artwork is a KAS-logo placeholder. */
export default function UtxoModeIntroPage({
  onLearnMore,
  onContinue,
  onSecondary,
}: UtxoModeIntroPageProps) {
  return (
    <div className="flex h-full w-full flex-col items-center justify-between bg-icy-blue-950 px-4 pb-6 pt-10">
      <div className="flex w-full flex-col items-center gap-6">
        <div className="flex w-full items-center justify-center gap-4 rounded-2xl border border-daintree-700 bg-daintree-800 px-6 py-10">
          <div className="flex items-start">
            {[0, 1, 2].map((i) => (
              <img
                key={i}
                src={kaspaLogo}
                alt=""
                className={`size-8 rounded-full ${i < 2 ? "-mr-2" : ""}`}
              />
            ))}
          </div>
          <ArrowRight aria-hidden="true" className="size-5 text-teal-500" />
          <img src={kaspaLogo} alt="" className="size-14 rounded-full" />
        </div>
        <div className="flex w-full flex-col items-center gap-2">
          <p className="text-xl font-bold text-gray-200">UTXO mode is on</p>
          <p className="text-center text-sm text-daintree-400">
            Your balance now shows as UTXOs on the Home UTXO tab. Combine small
            ones and pick which to use.
          </p>
          <button
            type="button"
            onClick={onLearnMore}
            className="flex items-center gap-1.5 pt-1 text-sm font-semibold text-icy-blue-400"
          >
            <Info aria-hidden="true" className="size-4" />
            What is a UTXO?
          </button>
        </div>
      </div>
      <div className="flex w-full flex-col gap-3">
        <Button size="lg" onClick={onContinue}>
          View UTXOs
        </Button>
        <Button variant="secondary" size="lg" onClick={onSecondary}>
          Close
        </Button>
      </div>
    </div>
  );
}
