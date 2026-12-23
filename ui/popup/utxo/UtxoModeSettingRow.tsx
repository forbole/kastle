import Switch from "@/ui/general/Switch";

export interface UtxoModeSettingRowProps {
  isOn: boolean;
  onChange?: (isOn: boolean) => void;
}

/** Settings row with a switch. Not SettingRow: that one is a button, and a switch cannot nest in a button. */
export default function UtxoModeSettingRow({
  isOn,
  onChange,
}: UtxoModeSettingRowProps) {
  return (
    <div className="flex h-[62px] w-full shrink-0 items-center justify-between rounded-xl border border-daintree-700 bg-white/10 px-5">
      <span className="text-sm font-semibold text-white">UTXO mode</span>
      <Switch
        checked={isOn}
        onChange={(v) => onChange?.(v)}
        label="UTXO mode"
        tone="onRow"
      />
    </div>
  );
}
