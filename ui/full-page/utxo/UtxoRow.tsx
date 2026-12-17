import { twMerge } from "tailwind-merge";
import kasIcon from "@/assets/images/network-logos/kaspa.svg";
import { UtxoCheckboxMark } from "@/ui/full-page/utxo/UtxoCheckbox";

export type UtxoStatus = "pending" | "maturing" | "inUse";

export interface UtxoItem {
  id: string;
  /** Display amount without unit, e.g. "12,480.25". */
  amount: string;
  /** Numeric amount in KAS; the page sums it for the footer. */
  amountValue: number;
  /** Fiat text as shown, e.g. "≈ $2,496.05". */
  fiat: string;
  /** Short date as shown, e.g. "Nov 30". */
  date: string;
  /** Sortable date: higher = newer. The page sorts by it. */
  dateValue: number;
  /** Set when the coin cannot be combined yet. Shows a badge and disables the row. */
  status?: UtxoStatus;
}

const BADGE: Record<UtxoStatus, { label: string; className: string }> = {
  pending: {
    label: "Pending",
    className: "bg-icy-blue-700/30 text-icy-blue-500",
  },
  maturing: {
    label: "Maturing",
    className: "bg-yellow-800/30 text-yellow-500",
  },
  inUse: { label: "In use", className: "bg-white/5 text-white" },
};

export interface UtxoRowProps {
  utxo: UtxoItem;
  isSelected: boolean;
  /** Fired on click or Enter / Space. `isRange` is true when Shift was held. */
  onToggle?: (isRange: boolean) => void;
  /** Disables the row even without a status, e.g. when fewer than 2 coins can be combined. */
  isDisabled?: boolean;
}

/** One coin. The whole row toggles selection; there is no details page. */
export default function UtxoRow({
  utxo,
  isSelected,
  onToggle,
  isDisabled: isForcedDisabled = false,
}: UtxoRowProps) {
  const isDisabled = isForcedDisabled || utxo.status !== undefined;
  const badge = utxo.status ? BADGE[utxo.status] : undefined;

  return (
    <div
      role="checkbox"
      aria-checked={isSelected}
      aria-disabled={isDisabled}
      tabIndex={isDisabled ? -1 : 0}
      onClick={(e) => !isDisabled && onToggle?.(e.shiftKey)}
      onKeyDown={(e) => {
        if (isDisabled) return;
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          onToggle?.(e.shiftKey);
        }
      }}
      className={twMerge(
        "flex w-full select-none items-center gap-3 border-b border-daintree-700 bg-white/5 px-4 py-2.5 text-left last:border-b-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-icy-blue-400",
        isDisabled ? "cursor-default" : "cursor-pointer hover:bg-white/10",
      )}
    >
      <img
        alt=""
        src={kasIcon}
        className="size-8 shrink-0 rounded-full bg-white object-cover"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-sm font-semibold text-white">{utxo.amount} KAS</p>
        <div className="flex items-center gap-2">
          <p className="text-xs text-daintree-400">
            {utxo.fiat} · {utxo.date}
          </p>
          {badge && (
            <span
              className={twMerge(
                "rounded-full px-1 py-px text-[10px] font-medium leading-4",
                badge.className,
              )}
            >
              <span className="px-0.5">{badge.label}</span>
            </span>
          )}
        </div>
      </div>
      <UtxoCheckboxMark
        state={isSelected ? "checked" : "unchecked"}
        isDisabled={isDisabled}
      />
    </div>
  );
}
