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

/**
 * True when a UTXO of `kas` is strictly smaller than the typed limit, which
 * must be text `parseAmount` accepts. The limit is compared digit for digit:
 * rounding it to sompi would turn 0.600000001 into 0.6 and miss a 0.6 UTXO.
 */
export function isSmallerThanLimit(kas: number, limitText: string): boolean {
  const sompi = toSompi(kas);
  // BigInt() throws on NaN and Infinity.
  if (!Number.isFinite(sompi)) return false;
  const [whole, fraction = ""] = limitText.trim().split(".");
  const decimals = Math.max(fraction.length, 8);
  const limit = BigInt(whole + fraction.padEnd(decimals, "0"));
  return BigInt(sompi) * 10n ** BigInt(decimals - 8) < limit;
}

export interface SelectByAmountPopoverProps {
  /** Typed size limit for one UTXO (not a total to reach), kept as text so partial input like "5." survives. */
  amount: string;
  /** How many available UTXOs are smaller than the amount. 0 dims the button. */
  matchCount: number;
  /** How many UTXOs can be selected at all. When all of them match, the line reads "All 50 available UTXOs". */
  availableCount: number;
  /** Sum of the matching UTXOs as shown, e.g. "31.20 KAS". */
  matchTotalLabel: string;
  /** The smallest available UTXO as shown, e.g. "0.50 KAS". Helps when nothing matches. Format it with enough decimals that a tiny UTXO does not read "0.00 KAS". */
  smallestLabel?: string;
  onAmountChange?: (amount: string) => void;
  onConfirm?: () => void;
  /** Outside click or Escape. */
  onClose?: () => void;
}

/** The line under the field. Nothing here is an error: the user only needs another number. */
function messageText({
  amount,
  matchCount,
  availableCount,
  matchTotalLabel,
  smallestLabel,
}: SelectByAmountPopoverProps): string {
  const trimmed = amount.trim();
  if (trimmed === "") return "";
  if (parseAmount(trimmed) === null) return "Enter a number above 0";
  if (matchCount === 0) {
    const none = `No UTXOs smaller than ${trimmed.replace(/\.$/, "")} KAS.`;
    return smallestLabel ? `${none} Your smallest is ${smallestLabel}.` : none;
  }
  const isAll = matchCount > 1 && matchCount === availableCount;
  const found = isAll
    ? `All ${matchCount} available UTXOs`
    : `${matchCount} ${matchCount === 1 ? "UTXO" : "UTXOs"} found`;
  return `${found}, ${matchTotalLabel} in total`;
}

/** "Select every UTXO smaller than [amount]". Position it under its button from the parent. */
export default function SelectByAmountPopover(
  props: SelectByAmountPopoverProps,
) {
  const { amount, matchCount, onAmountChange, onConfirm, onClose } = props;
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

  const inputId = useId();
  const messageId = useId();
  const isValid = parseAmount(amount) !== null;
  const isDisabled = !isValid || matchCount === 0;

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
      aria-label="Select small UTXOs"
      className="flex w-[320px] flex-col gap-3 rounded-xl border border-daintree-700 bg-daintree-800 p-4"
    >
      <p className="text-base font-semibold text-white">Select small UTXOs</p>
      <label htmlFor={inputId} className="text-sm text-daintree-400">
        Select every UTXO smaller than
        <span className="sr-only">, amount in KAS</span>
      </label>
      <div className="flex items-center justify-between rounded-lg border border-daintree-700 bg-icy-blue-950 px-4 py-3 text-sm focus-within:border-icy-blue-400 focus-within:ring-1 focus-within:ring-icy-blue-400">
        <input
          id={inputId}
          ref={inputRef}
          aria-invalid={amount.trim() !== "" && !isValid}
          aria-describedby={messageId}
          inputMode="decimal"
          placeholder="0"
          value={amount}
          onChange={(e) => onAmountChange?.(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            // Confirming moves focus back to the trigger; without this the same
            // key press would click it and open the popover again.
            e.preventDefault();
            if (!isDisabled) onConfirm?.();
          }}
          className="min-w-0 flex-1 border-0 bg-transparent p-0 text-white placeholder:text-daintree-400 focus:outline-none focus:ring-0"
        />
        <span className="text-daintree-400">KAS</span>
      </div>
      {/* Always mounted, so screen readers announce it. One line is reserved; the no-match text can take two. */}
      <p
        id={messageId}
        role="status"
        className="min-h-4 text-xs text-daintree-400"
      >
        {messageText(props)}
      </p>
      <Button size="lg" disabled={isDisabled} onClick={onConfirm}>
        {isDisabled
          ? "Select UTXOs"
          : `Select ${matchCount} ${matchCount === 1 ? "UTXO" : "UTXOs"}`}
      </Button>
    </div>
  );
}
