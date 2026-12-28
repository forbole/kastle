import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronUp, Copy } from "lucide-react";

export interface UtxoRawDetailsData {
  /** One line per input, e.g. "4f9a1c…d27e:0 · 12,480.25 KAS". */
  inputs: string[];
  /** One line per output, address first; keep the `kaspa:` prefix. */
  outputs: string[];
  feeLabel: string;
  mass: string;
}

export interface UtxoRawDetailsProps {
  isOpen: boolean;
  details: UtxoRawDetailsData;
  onToggle?: () => void;
  onCopy?: () => void;
}

/** "Raw Details" row that expands in place into the raw transaction card. */
export default function UtxoRawDetails({
  isOpen,
  details,
  onToggle,
  onCopy,
}: UtxoRawDetailsProps) {
  const Chevron = isOpen ? ChevronUp : ChevronDown;
  // The tick is local UI state: it shows for 2 s after a tap, whatever onCopy does.
  const [isCopied, setIsCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <div className="flex w-full flex-col gap-3">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={onToggle}
        className="flex w-full items-center justify-between px-4 pt-1 text-sm font-medium text-daintree-400"
      >
        Raw Details
        <Chevron aria-hidden="true" className="size-4" />
      </button>
      {isOpen && (
        <div className="flex flex-col gap-3 rounded-xl border border-daintree-700 bg-daintree-800 p-4 text-xs">
          <div className="flex items-center justify-between">
            <p className="text-daintree-400">Raw transaction</p>
            <button
              type="button"
              aria-label="Copy raw transaction"
              onClick={() => {
                onCopy?.();
                setIsCopied(true);
                if (timer.current) clearTimeout(timer.current);
                timer.current = setTimeout(() => setIsCopied(false), 2000);
              }}
              className="flex h-6 w-[34px] items-center justify-center rounded-full bg-daintree-500 text-white hover:bg-daintree-400"
            >
              {isCopied ? (
                <Check aria-hidden="true" className="size-3.5" />
              ) : (
                <Copy aria-hidden="true" className="size-3.5" />
              )}
            </button>
            {/* Always mounted with the card so the copy feedback is announced. */}
            <span role="status" className="sr-only">
              {isCopied ? "Copied" : ""}
            </span>
          </div>
          <div className="flex flex-col gap-0.5">
            <p className="text-daintree-400">
              Inputs ({details.inputs.length})
            </p>
            {details.inputs.map((line, i) => (
              <p key={`${i}:${line}`} className="font-mono text-white">
                {line}
              </p>
            ))}
          </div>
          <div className="flex flex-col gap-0.5">
            <p className="text-daintree-400">
              Outputs ({details.outputs.length})
            </p>
            {details.outputs.map((line, i) => (
              // two transactions can have the same output line
              <p key={`${i}:${line}`} className="font-mono text-white">
                {line}
              </p>
            ))}
          </div>
          <div className="flex gap-6">
            <p>
              <span className="text-daintree-400">Fee</span>{" "}
              <span className="font-mono text-white">{details.feeLabel}</span>
            </p>
            <p>
              <span className="text-daintree-400">Mass</span>{" "}
              <span className="font-mono text-white">{details.mass}</span>
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
