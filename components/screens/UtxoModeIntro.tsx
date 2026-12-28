import { useState } from "react";
import { useNavigate } from "react-router-dom";
import UtxoSheet from "@/components/dashboard/UtxoSheet";
import { useUtxoOverview } from "@/hooks/utxo/useUtxoOverview";
import { openUtxoPage } from "@/lib/utxo/open-page";
import UtxoModeIntroPage from "@/ui/popup/utxo/UtxoModeIntroPage";

/** Shown once, after UTXO mode is first turned on. */
export default function UtxoModeIntro() {
  const navigate = useNavigate();
  const overview = useUtxoOverview();
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  return (
    <div className="relative h-full">
      <UtxoModeIntroPage
        onLearnMore={() => setIsSheetOpen(true)}
        onContinue={() => void openUtxoPage()}
        onSecondary={() => navigate(-1)}
      />
      <UtxoSheet
        isOpen={isSheetOpen}
        onClose={() => setIsSheetOpen(false)}
        overview={overview}
      />
    </div>
  );
}
