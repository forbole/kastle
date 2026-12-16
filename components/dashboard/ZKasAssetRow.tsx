import { useNavigate } from "react-router-dom";
import zkasIcon from "@/assets/images/network-logos/zkas.svg";
import { ROW } from "@/components/dashboard/TokenListItem";
import TokenRow from "@/ui/popup/dashboard/TokenRow";

/**
 * The ZKAS row of the asset list, which opens the ZKAS detail; with no ZKas
 * account, how to get one instead. No price or fiat line: ZKAS has no price
 * source.
 */
export default function ZKasAssetRow({
  noAccount,
  hidden,
  balance,
}: {
  noAccount: boolean;
  hidden: boolean;
  balance?: string;
}) {
  const navigate = useNavigate();
  return noAccount ? (
    <p className="text-sm text-daintree-200">
      Choose a ZKas wallet from the wallet switcher, or import a spending seed
      in Import Wallet.
    </p>
  ) : (
    <button
      type="button"
      data-testid="zkas-row"
      className={`${ROW} cursor-pointer`}
      onClick={() => navigate("/zkas-asset")}
    >
      <TokenRow
        logo={zkasIcon}
        chainLogo={zkasIcon}
        ticker="ZKAS"
        balance={hidden ? "*****" : (balance ?? "—")}
      />
    </button>
  );
}
