import { Check, Minus } from "lucide-react";
import { twMerge } from "tailwind-merge";

export type UtxoCheckboxState = "unchecked" | "checked" | "indeterminate";

/** The 16px box only. Rows and groups draw it inside a clickable parent. */
export function UtxoCheckboxMark({
  state,
  isDisabled = false,
}: {
  state: UtxoCheckboxState;
  isDisabled?: boolean;
}) {
  const isOn = state !== "unchecked";
  return (
    <span
      aria-hidden="true"
      className={twMerge(
        "flex size-5 shrink-0 items-center justify-center",
        isDisabled && "opacity-35",
      )}
    >
      <span
        className={twMerge(
          "flex size-4 items-center justify-center rounded border",
          isOn
            ? "border-icy-blue-400 bg-icy-blue-400"
            : "border-daintree-700 bg-icy-blue-950",
        )}
      >
        {state === "checked" && (
          <Check className="size-3.5 text-white" strokeWidth={3} />
        )}
        {state === "indeterminate" && (
          <Minus className="size-3.5 text-white" strokeWidth={3} />
        )}
      </span>
    </span>
  );
}

export interface UtxoCheckboxProps {
  state: UtxoCheckboxState;
  isDisabled?: boolean;
  /** Accessible name; the box has no visible text of its own. */
  label: string;
  onChange?: () => void;
}

/** Stand-alone checkbox for the "Total" row and group headers. */
export default function UtxoCheckbox({
  state,
  isDisabled = false,
  label,
  onChange,
}: UtxoCheckboxProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={state === "indeterminate" ? "mixed" : state === "checked"}
      aria-label={label}
      disabled={isDisabled}
      onClick={onChange}
      // -m-1 p-1 grows the hit area from 20 px to 28 px without moving anything.
      className="-m-1 shrink-0 rounded p-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-icy-blue-400 disabled:cursor-not-allowed"
    >
      <UtxoCheckboxMark state={state} isDisabled={isDisabled} />
    </button>
  );
}
