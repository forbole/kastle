import { useEffect, useRef } from "react";
import Button from "@/ui/general/Button";

export interface SelectByAmountPopoverProps {
  /** Typed amount, kept as text so partial input like "5." survives. */
  amount: string;
  /** What the amount would select, e.g. "48 of 50 available UTXOs · 31.20 KAS". Computed by the data layer. */
  previewLabel: string;
  isConfirmDisabled?: boolean;
  onAmountChange?: (amount: string) => void;
  onConfirm?: () => void;
  /** Outside click or Escape. */
  onClose?: () => void;
}

/** "Select every available UTXO smaller than this amount." Position it under its button from the parent. */
export default function SelectByAmountPopover({
  amount,
  previewLabel,
  isConfirmDisabled = false,
  onAmountChange,
  onConfirm,
  onClose,
}: SelectByAmountPopoverProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose?.();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose?.();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Select by amount"
      className="flex w-[320px] flex-col gap-3 rounded-xl border border-daintree-700 bg-daintree-800 p-4 shadow-xl"
    >
      <p className="text-base font-semibold text-white">Select by amount</p>
      <p className="text-xs leading-4 text-daintree-400">
        Selects every available UTXO smaller than this amount.
      </p>
      <label className="flex items-center justify-between rounded-lg border border-daintree-700 bg-icy-blue-950 px-4 py-[13px] text-sm">
        <input
          aria-label="Amount in KAS"
          inputMode="decimal"
          value={amount}
          onChange={(e) => onAmountChange?.(e.target.value)}
          className="min-w-0 flex-1 border-0 bg-transparent p-0 text-white focus:outline-none focus:ring-0"
        />
        <span className="text-daintree-400">KAS</span>
      </label>
      <p className="text-xs text-daintree-400">{previewLabel}</p>
      <Button size="lg" disabled={isConfirmDisabled} onClick={onConfirm}>
        Confirm
      </Button>
    </div>
  );
}
