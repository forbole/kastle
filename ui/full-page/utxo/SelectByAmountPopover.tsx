import { useEffect, useId, useRef } from "react";
import Button from "@/ui/general/Button";

/**
 * KAS as whole sompi (1 KAS = 1e8). Compare amounts in sompi, never as raw
 * floats: 0.1 + 0.7 is 0.7999999999999999, which is not equal to 0.8.
 */
export const toSompi = (kas: number) => Math.round(kas * 1e8);

/**
 * Typed text to a positive amount, or null when it is not one. Spaces around
 * it are ignored; "5", "5.5", "0.25", ".5" and "5555" are valid, while "",
 * "abc", "0", "-3", "1.2.3" and "1e3" are not.
 */
export function parseAmount(text: string): number | null {
  const trimmed = text.trim();
  if (!/^(\d+\.?\d*|\.\d+)$/.test(trimmed)) return null;
  const value = parseFloat(trimmed);
  return Number.isFinite(value) && value > 0 ? value : null;
}

export interface SelectByAmountPopoverProps {
  /** Typed amount, kept as text so partial input like "5." survives. */
  amount: string;
  /** What the amount would select, e.g. "48 of 50 available UTXOs · 31.20 KAS". Computed by the data layer; shown only while the amount is valid. */
  previewLabel?: string;
  /** Total KAS of the available UTXOs. A valid amount above it shows an error and dims Confirm. */
  availableKas?: number;
  /** Extra reason to dim Confirm, e.g. when a valid amount matches no UTXO. An invalid amount always dims it. */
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
  availableKas,
  isConfirmDisabled = false,
  onAmountChange,
  onConfirm,
  onClose,
}: SelectByAmountPopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Focus moves into the input on open. On close it goes back to where it was,
  // unless the user already moved it to another control.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    return () => {
      const active = document.activeElement;
      if (!active || active === document.body) previous?.focus?.();
    };
  }, []);

  const errorId = useId();
  const limit = parseAmount(amount);
  const isValid = limit !== null;
  const isOverBalance =
    limit !== null &&
    availableKas !== undefined &&
    toSompi(limit) > toSompi(availableKas);
  // Invalid only when there is something wrong: typed text that is not an amount, or over the balance.
  const hasError = isOverBalance || (amount.trim() !== "" && !isValid);
  const isDisabled = !isValid || isOverBalance || isConfirmDisabled;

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
      className="flex w-[320px] flex-col gap-3 rounded-xl border border-daintree-700 bg-daintree-800 p-4"
    >
      <p className="text-base font-semibold text-white">Select by amount</p>
      <p className="text-xs leading-4 text-daintree-400">
        Selects every available UTXO smaller than this amount.
      </p>
      <label className="flex items-center justify-between rounded-lg border border-daintree-700 bg-icy-blue-950 px-4 py-3 text-sm focus-within:border-icy-blue-400 focus-within:ring-1 focus-within:ring-icy-blue-400">
        <input
          ref={inputRef}
          aria-label="Amount in KAS"
          aria-invalid={hasError}
          aria-describedby={isOverBalance ? errorId : undefined}
          inputMode="decimal"
          value={amount}
          onChange={(e) => onAmountChange?.(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !isDisabled) onConfirm?.();
          }}
          className="min-w-0 flex-1 border-0 bg-transparent p-0 text-white focus:outline-none focus:ring-0"
        />
        <span className="text-daintree-400">KAS</span>
      </label>
      {isOverBalance && (
        <p id={errorId} role="alert" className="text-xs text-red-500">
          Amount exceeds your available KAS
        </p>
      )}
      {isValid && !isOverBalance && previewLabel && (
        <p className="text-xs text-daintree-400">{previewLabel}</p>
      )}
      <Button size="lg" disabled={isDisabled} onClick={onConfirm}>
        Confirm
      </Button>
    </div>
  );
}
