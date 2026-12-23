import { useNavigate } from "react-router-dom";
import useRpcClientStateful from "@/hooks/useRpcClientStateful";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import {
  clearDoneBanner,
  doneBannerKey,
  useDoneBanner,
} from "@/lib/utxo/done-banner";
import type { UtxoOverview } from "@/lib/utxo/overview";
import UtxoBanner from "@/ui/popup/utxo/UtxoBanner";

/** Offers the combine when it lowers send fees; after one, says it is done. */
export default function UtxoHomeBanner({
  overview,
  onInfo,
}: {
  overview?: UtxoOverview;
  onInfo: () => void;
}) {
  const navigate = useNavigate();
  const { account } = useWalletManager();
  const { networkId } = useRpcClientStateful();
  const key = doneBannerKey(networkId, account?.address);
  const done = useDoneBanner(key);
  if (key && done) {
    return (
      <UtxoBanner state="done" {...done} onClose={() => clearDoneBanner(key)} />
    );
  }
  if (!overview?.showBanner) return null;
  return (
    <UtxoBanner
      smallUtxoCount={overview.smallCount}
      onInfo={onInfo}
      onCombine={() => navigate("/utxo-combine")}
    />
  );
}
