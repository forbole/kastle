import Layer2AssetImage from "../Layer2AssetImage";
import { getChainImage, getChainTokenSymbol } from "@/lib/layer2";
import { useNavigate } from "react-router-dom";
import {
  formatHoldingUsd,
  formatTokenPrice,
  symbolForCurrencyCode,
  formatTokenAmount,
} from "@/lib/utils.ts";
import { useSettings } from "@/hooks/useSettings";
import kasIcon from "@/assets/images/network-logos/kaspa.svg";
import useEvmKasBalance from "@/hooks/evm/useEvmKasBalance";

export default function EvmKasAsset({ chainId }: { chainId: `0x${string}` }) {
  const [settings] = useSettings();
  const navigate = useNavigate();
  const kaspaPrice = useKaspaPrice();
  const { data } = useEvmKasBalance(chainId);
  // No data: not read yet, or the RPC failed. Unknown is not 0.
  const isUnknown = data === undefined;
  const balance = parseFloat(data?.balance ?? "0");

  const fiatKaspaPrice = kaspaPrice.kaspaPrice;
  const fiatBalance = balance * kaspaPrice.kaspaPrice;

  const { amount: tokenPriceCurrency, code: tokenPriceCurrencyCode } =
    useCurrencyValue(fiatKaspaPrice);
  const { amount: totalBalanceCurrency, code: currencyCode } =
    useCurrencyValue(fiatBalance);

  const showBalance = !settings?.hideBalances;
  const tokenSymbol = getChainTokenSymbol(chainId);

  return (
    <div
      className="flex cursor-pointer items-center gap-3 rounded-xl border border-daintree-700 bg-daintree-800 p-3 hover:border-white"
      onClick={() => navigate(`/evm-asset/${chainId}`)}
    >
      <Layer2AssetImage
        tokenImage={kasIcon}
        chainImage={getChainImage(chainId as `0x${string}`)}
      />
      <div className="flex flex-grow flex-col gap-1">
        <div className="flex items-start justify-between text-base text-white">
          <div className="flex flex-col gap-1">
            <span>{tokenSymbol}</span>
            {settings?.isLegacyEvmAddressEnabled && (
              <span className="text-xs text-daintree-400">
                Legacy EVM address
              </span>
            )}
          </div>
          <span>
            {!showBalance
              ? "*****"
              : isUnknown
                ? "—"
                : formatTokenAmount(balance)}
          </span>
        </div>
        <div className="flex items-center justify-between text-sm text-daintree-400">
          <span>
            {formatTokenPrice(tokenPriceCurrency, tokenPriceCurrencyCode)}
          </span>
          <span>
            {!showBalance
              ? `≈ ${symbolForCurrencyCode(currencyCode)}*****`
              : isUnknown
                ? "—"
                : `≈ ${formatHoldingUsd(totalBalanceCurrency, currencyCode)}`}
          </span>
        </div>
      </div>
    </div>
  );
}
