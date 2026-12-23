const SOMPI_PER_KAS = 100_000_000n;

/** Whole and fractional part converted apart, so a large balance keeps its sompi. */
export const sompiToKas = (sompi: bigint) =>
  Number(sompi / SOMPI_PER_KAS) + Number(sompi % SOMPI_PER_KAS) / 1e8;

const kasFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 8,
});

/** "31.20", "321,154.20", "0.00062": 2 decimals at least, 8 when they matter. */
export const formatKasAmount = (kas: number) => kasFormat.format(kas);

export const kasLabel = (sompi: bigint) =>
  `${formatKasAmount(sompiToKas(sompi))} KAS`;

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
