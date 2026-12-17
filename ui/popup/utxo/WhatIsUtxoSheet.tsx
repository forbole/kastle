import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import Button from "@/ui/general/Button";
import Switch from "@/ui/general/Switch";

export interface WhatIsUtxoSheetProps {
  isOpen: boolean;
  isUtxoModeOn: boolean;
  onUtxoModeChange?: (isOn: boolean) => void;
  /** Scrim or the X button. */
  onClose?: () => void;
  /** The pinned "Combine now" button. */
  onCombine?: () => void;
}

const CASH_EXAMPLE = [
  { label: "You hand over", value: "$100" },
  { operator: "−" },
  { label: "You pay", value: "$70" },
  { operator: "=" },
  { label: "Change", value: "$30" },
];

/** Bottom sheet over a scrim. The body scrolls; the button stays pinned. */
export default function WhatIsUtxoSheet({
  isOpen,
  isUtxoModeOn,
  onUtxoModeChange,
  onClose,
  onCombine,
}: WhatIsUtxoSheetProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  // Latest onClose, so a new callback each render does not re-run the focus effect.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Escape closes; focus moves into the sheet on open and back to the trigger on close.
  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCloseRef.current?.();
        return;
      }
      if (e.key !== "Tab") return;
      // Keep Tab and Shift+Tab inside the sheet, wrapping at both ends.
      const dialog = dialogRef.current;
      if (!dialog) return;
      const items = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), [role="switch"], [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!dialog.contains(active) || active === dialog) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="absolute inset-0 z-10 flex flex-col justify-end">
      <button
        type="button"
        aria-label="Close"
        // Mouse-only dismiss; keyboard users have the X button and Escape.
        tabIndex={-1}
        className="absolute inset-0 bg-black/60"
        onClick={onClose}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="What is a UTXO?"
        tabIndex={-1}
        className="relative flex max-h-[522px] flex-col rounded-t-2xl border border-daintree-700 bg-daintree-800 pt-6 focus:outline-none"
      >
        <div className="flex items-center justify-between px-4 pb-3">
          <h2 className="text-lg font-semibold text-white">What is a UTXO?</h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            // -m-2 p-2 grows the hit area from 20 px to 36 px; the icon stays 20 px.
            className="-m-2 p-2 text-white"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4 pt-1">
          <p className="text-sm leading-5 text-gray-200">
            A UTXO is one spendable piece of KAS. Your balance is the total of
            all your UTXOs. It works like cash: you hand over a whole note and
            get change back.
          </p>
          <div className="flex items-center gap-2 whitespace-nowrap">
            {CASH_EXAMPLE.map((item, i) =>
              "operator" in item ? (
                <span key={i} className="text-sm text-daintree-400">
                  {item.operator}
                </span>
              ) : (
                <div
                  key={i}
                  className="flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg bg-white/5 px-1 py-2"
                >
                  <span className="text-xs text-daintree-400">
                    {item.label}
                  </span>
                  <span className="text-sm font-semibold text-white">
                    {item.value}
                  </span>
                </div>
              ),
            )}
          </div>
          <p className="text-sm leading-5 text-gray-200">
            KAS works the same way. A payment spends whole UTXOs, and the change
            returns as a new UTXO.
          </p>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-daintree-700 bg-white/5 px-4 py-3">
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="text-[15px] font-semibold text-white">UTXO mode</p>
              <p className="text-xs text-daintree-400">Pick UTXOs yourself</p>
            </div>
            <Switch
              label="UTXO mode"
              checked={isUtxoModeOn}
              onChange={(isOn) => onUtxoModeChange?.(isOn)}
              tone="onRow"
            />
          </div>
          <div className="flex flex-col text-sm leading-5">
            <p className="font-semibold text-white">Why combine small UTXOs?</p>
            <p className="text-gray-200">
              Sends that use many small UTXOs pay a higher network fee.
              Combining them into 1 makes sends cheaper.
            </p>
          </div>
        </div>
        <div className="px-4 pb-4 pt-3">
          <Button size="lg" onClick={onCombine}>
            Combine now
          </Button>
        </div>
      </div>
    </div>
  );
}
