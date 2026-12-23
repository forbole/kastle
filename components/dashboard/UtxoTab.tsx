import { useSettings } from "@/hooks/useSettings";
import { kasLabel } from "@/lib/utxo/format";
import { openUtxoPage } from "@/lib/utxo/open-page";
import type { UtxoOverview } from "@/lib/utxo/overview";
import UtxoTabCard from "@/ui/popup/utxo/UtxoTabCard";

/** Home's UTXO tab. Empty until the UTXOs are known: no count is no "0 UTXOs". */
export default function UtxoTab({ overview }: { overview?: UtxoOverview }) {
  const [settings] = useSettings();
  if (!overview) return null;
  return (
    <UtxoTabCard
      utxoCount={overview.utxoCount}
      totalLabel={
        settings?.hideBalances
          ? "***** KAS"
          : kasLabel(BigInt(overview.totalSompi))
      }
      onOpen={() => void openUtxoPage()}
    />
  );
}
