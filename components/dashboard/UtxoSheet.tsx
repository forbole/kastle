import { useNavigate } from "react-router-dom";
import { useUtxoMode } from "@/hooks/utxo/useUtxoMode";
import { openUtxoPage } from "@/lib/utxo/open-page";
import type { UtxoOverview } from "@/lib/utxo/overview";
import WhatIsUtxoSheet from "@/ui/popup/utxo/WhatIsUtxoSheet";

/** "What is a UTXO?" over Home or the intro. Its parent must be `relative`. */
export default function UtxoSheet({
  isOpen,
  onClose,
  overview,
}: {
  isOpen: boolean;
  onClose: () => void;
  overview?: UtxoOverview;
}) {
  const navigate = useNavigate();
  const { isOn, setUtxoMode } = useUtxoMode();
  return (
    <WhatIsUtxoSheet
      isOpen={isOpen}
      isUtxoModeOn={isOn}
      onUtxoModeChange={(next) => void setUtxoMode(next)}
      onClose={onClose}
      // asked for the small ones, the full tab says why they cannot be combined:
      // too few of them, or worth less than their fee
      onCombine={() =>
        overview?.isSmallCombinable
          ? navigate("/utxo-combine")
          : void openUtxoPage({ select: "small" })
      }
    />
  );
}
