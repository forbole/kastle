import useKaspaPrice from "@/hooks/useKaspaPrice";

/**
 * ZKAS is pegged 1:1 to KAS, so it is valued at the KAS/USD rate: the current
 * one and the one from a day ago (the 24h performance). The price is not
 * account-scoped, so it is safe on a ZKas account.
 */
export default function useZKasPrice() {
  const { kaspaPrice, lastDayKaspaPrice } = useKaspaPrice();
  return { price: kaspaPrice, lastDayPrice: lastDayKaspaPrice };
}
