import UtxoCheckbox, {
  type UtxoCheckboxState,
} from "@/ui/full-page/utxo/UtxoCheckbox";

export interface UtxoAddressGroupProps {
  /** Address as shown, always with its `kaspa:` prefix; shorten the body, never the prefix. */
  addressLabel: string;
  utxoCount: number;
  /** Group total as shown, e.g. "321,151.70 KAS". */
  totalLabel: string;
  /** Indeterminate when only some of the group's available rows are ticked. */
  checkboxState: UtxoCheckboxState;
  /** True when no row in the group can be selected. */
  isCheckboxDisabled?: boolean;
  onToggleGroup?: () => void;
  /** The group's UtxoRow list. */
  children?: React.ReactNode;
}

/** Static group header (no collapse) plus its rows. */
export default function UtxoAddressGroup({
  addressLabel,
  utxoCount,
  totalLabel,
  checkboxState,
  isCheckboxDisabled = false,
  onToggleGroup,
  children,
}: UtxoAddressGroupProps) {
  return (
    <div className="flex w-full shrink-0 flex-col overflow-hidden rounded-xl border border-daintree-700">
      <div className="flex items-center justify-between border-b border-daintree-700 bg-white/5 px-4 py-2.5 last:border-b-0">
        <p className="text-sm text-daintree-400">
          {addressLabel} · {utxoCount === 1 ? "1 UTXO" : `${utxoCount} UTXOs`}
        </p>
        <div className="flex items-center gap-3">
          <p className="text-sm font-medium text-white">{totalLabel}</p>
          <UtxoCheckbox
            state={checkboxState}
            isDisabled={isCheckboxDisabled}
            label={`Select all UTXOs of ${addressLabel}`}
            onChange={onToggleGroup}
          />
        </div>
      </div>
      {children}
    </div>
  );
}
