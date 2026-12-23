const SOMPI_PER_KAS = 100_000_000n;

/**
 * For fiat values, sorting and approximate amounts: above about 67 million KAS
 * a number no longer holds every sompi. kasLabel is exact.
 */
export const sompiToKas = (sompi: bigint) =>
  Number(sompi / SOMPI_PER_KAS) + Number(sompi % SOMPI_PER_KAS) / 1e8;

const kasFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 8,
});

/** "31.20", "321,154.20", "0.00062": 2 decimals at least, 8 when they matter. */
export const formatKasAmount = (kas: number) => kasFormat.format(kas);

const wholeFormat = new Intl.NumberFormat("en-US");

/** The exact amount, with the decimals of formatKasAmount. */
export function kasLabel(sompi: bigint) {
  const decimals = (sompi % SOMPI_PER_KAS)
    .toString()
    .padStart(8, "0")
    // the first 2 always stay
    .replace(/0{1,6}$/, "");
  return `${wholeFormat.format(sompi / SOMPI_PER_KAS)}.${decimals} KAS`;
}

const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
});

/** "Nov 30", or "–" when the time is not known. */
export const utxoDateLabel = (ms?: number) =>
  ms === undefined ? "–" : dateFormat.format(ms);

/** "4f9a1c…d27e:0" */
export const shortOutpoint = (txid: string, index: number) =>
  `${txid.slice(0, 6)}…${txid.slice(-4)}:${index}`;
