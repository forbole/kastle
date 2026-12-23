import { useCallback } from "react";
import useCurrencyValue from "@/hooks/useCurrencyValue";
import useKaspaPrice from "@/hooks/useKaspaPrice";
import { formatHoldingUsd } from "@/lib/utils";
import { formatKasAmount } from "@/lib/utxo/format";

/** KAS and fiat text of the UTXO screens, in the user's currency. */
export function useUtxoFormat(): {
  formatKas: (kas: number) => string;
  /** "≈ $6.24", or "≈ –" while the price is not known. */
  formatFiat: (kas: number) => string;
  /** "$6.24"; undefined while the price is not known. */
  fiatOf: (kas: number) => string | undefined;
  currencyCode: string;
} {
  const { kaspaPrice } = useKaspaPrice();
  const { amount: perKas, code } = useCurrencyValue(kaspaPrice);
  const fiatOf = useCallback(
    (kas: number) =>
      perKas > 0 ? formatHoldingUsd(kas * perKas, code) : undefined,
    [perKas, code],
  );
  const formatFiat = useCallback(
    (kas: number) => `≈ ${fiatOf(kas) ?? "–"}`,
    [fiatOf],
  );
  return { formatKas: formatKasAmount, formatFiat, fiatOf, currencyCode: code };
}
