import { expect, test } from "@playwright/test";
import type { KaspaTxHistoryItem } from "@/hooks/useKasTxHistory";
import type { CombineRecord } from "@/lib/utxo/combine-history";
import { loadBundle } from "./utxo-modules";

// How a combine reads in the KAS history: the chain data goes through the real
// adapter first, then the wallet's own record of what it sent reshapes it.

type Modules = Pick<
  typeof import("@/lib/history/from-kas"),
  "toHistoryRecord"
> &
  Pick<
    typeof import("@/lib/utxo/combine-history"),
    "asCombineHistoryRecord" | "combineRowExtras"
  >;

let m: Modules;
test.beforeAll(async () => {
  m = await loadBundle<Modules>(
    "kastle-history-kas-combine",
    [
      `export { toHistoryRecord } from "@/lib/history/from-kas";`,
      `export { asCombineHistoryRecord, combineRowExtras } from "@/lib/utxo/combine-history";`,
    ],
    [
      {
        // only its explorer links are read
        name: "stub-settings",
        setup(b) {
          b.onResolve({ filter: /^@\/components\/screens\/Settings$/ }, () => ({
            path: "settings",
            namespace: "stub-settings",
          }));
          b.onLoad({ filter: /.*/, namespace: "stub-settings" }, () => ({
            contents: `export const explorerTxLinks = { mainnet: "https://explorer.test/txs/" };`,
          }));
        },
      },
    ],
  );
});

const OWN = "kaspa:qown";
const OWN_2 = "kaspa:qown2";
const combine: CombineRecord = {
  txid: "aa".repeat(32),
  networkId: "mainnet",
  address: OWN,
  combinedCount: 3,
  amountSompi: "800000000",
  feeSompi: "386300",
  at: 1,
};
const tx = (inputs: [string, number][]): KaspaTxHistoryItem => ({
  txHash: combine.txid,
  inputs: inputs.map(([address, amount]) => ({ address, amount })),
  outputs: [{ address: OWN, amount: 799_613_700 }],
  timeMs: 1_700_000_000_000,
  isAccepted: true,
});
const chain = (inputs: [string, number][]) =>
  m.toHistoryRecord(tx(inputs), OWN, {
    network: "mainnet" as never,
    usdPrice: 0.5,
  });

test("the row names it, with what was combined and the fee", () => {
  expect(m.combineRowExtras(combine)).toEqual({
    titleText: "Combined UTXOs",
    amountText: "8.00 KAS",
    fiatText: "Fee 0.003863 KAS",
  });
});

test("a combine over two addresses is received by the chain data, and becomes a self row", () => {
  const record = chain([
    [OWN, 200_000_000],
    [OWN_2, 600_000_000],
  ]);
  expect(record.kind).toBe("receive");
  const shown = m.asCombineHistoryRecord(record, combine, 0.5);
  expect(shown).toMatchObject({
    id: record.id,
    txid: combine.txid,
    kind: "self",
    direction: "self",
    amount: { value: { raw: "800000000", decimals: 8, symbol: "KAS" } },
    counterparty: { value: null },
    fee: { value: { raw: "386300", symbol: "KAS" } },
    // what the chain knows stays the chain's
    time: record.time,
    status: record.status,
    explorer: record.explorer,
  });
  expect(shown.fiat.value?.usd).toBeCloseTo(4, 8);
});

test("a combine over one address keeps its kind and shows what went in", () => {
  const record = chain([
    [OWN, 200_000_000],
    [OWN, 600_000_000],
  ]);
  expect(record.kind).toBe("self");
  const shown = m.asCombineHistoryRecord(record, combine);
  expect(shown.amount.value?.raw).toBe("800000000");
  // no price: no value, not "$0"
  expect(shown.fiat.value).toBeNull();
});
