import { useNavigate } from "react-router-dom";
import zkasIcon from "@/assets/images/network-logos/zkas.svg";
import { ROW } from "@/components/dashboard/TokenListItem";
import TokenRow from "@/ui/popup/dashboard/TokenRow";
import {
  formatHoldingUsd,
  formatTokenPrice,
  symbolForCurrencyCode,
} from "@/lib/utils.ts";
import { zkasToFloat } from "@/lib/zkas/amount";
import useZKasPrice from "@/hooks/useZKasPrice";
import useCurrencyValue from "@/hooks/useCurrencyValue.ts";

/**
 * The ZKAS row of the asset list, which opens the ZKAS detail; with no ZKas
 * account, how to get one instead. Price and holding value as the other rows,
 * at the KAS rate (ZKAS is pegged 1:1 to KAS).
 */
export default function ZKasAssetRow({
  noAccount,
  hidden,
  balance,
  balanceSompi,
}: {
  noAccount: boolean;
  hidden: boolean;
  balance?: string;
  balanceSompi?: bigint;
}) {
  const navigate = useNavigate();
  const { price } = useZKasPrice();
  const { amount: fiatPrice, code: currencyCode } = useCurrencyValue(price);
  const { amount: fiatValue } = useCurrencyValue(
    balanceSompi === undefined ? 0 : zkasToFloat(balanceSompi) * price,
  );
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
        price={formatTokenPrice(fiatPrice, currencyCode)}
        balance={hidden ? "*****" : (balance ?? "—")}
        // No holding value before the balance loads.
        fiat={
          balanceSompi === undefined
            ? undefined
            : `≈ ${
                hidden
                  ? `${symbolForCurrencyCode(currencyCode)}*****`
                  : formatHoldingUsd(fiatValue, currencyCode)
              }`
        }
      />
    </button>
  );
}
