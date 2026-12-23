import { storage } from "wxt/storage";
import type { HistoryRecord } from "@/lib/history/types";
import { kasLabel, sompiToKas } from "@/lib/utxo/format";
import type { HistoryRowExtras } from "@/ui/popup/history/HistoryRow";

// The chain shows a combine as a plain transfer to oneself: the wallet's own
// record of what it sent is what names it in the KAS history.
const KEY = "local:utxo_combine_history";
const MAX_RECORDS = 100;

/** One combine transaction. `address` is the account's own. */
export type CombineRecord = {
  txid: string;
  networkId: string;
  address: string;
  combinedCount: number;
  /** Sum of its inputs. */
  amountSompi: string;
  feeSompi: string;
  at: number;
};

const readAll = async () => (await storage.getItem<CombineRecord[]>(KEY)) ?? [];

// read, change, write: one at a time, or two callers lose each other's record
let queue: Promise<unknown> = Promise.resolve();

export function addCombineRecord(record: CombineRecord): Promise<void> {
  const run = queue.then(async () => {
    const records = await readAll();
    if (records.some(({ txid }) => txid === record.txid)) return;
    await storage.setItem(KEY, [...records, record].slice(-MAX_RECORDS));
  });
  queue = run.catch(() => undefined);
  return run;
}

export async function readCombineRecords(
  networkId: string,
  address: string,
): Promise<CombineRecord[]> {
  return (await readAll()).filter(
    (record) => record.networkId === networkId && record.address === address,
  );
}

/** What the history row of a combine reads. */
export function combineRowExtras(
  combine: CombineRecord,
): Pick<HistoryRowExtras, "titleText" | "amountText" | "fiatText"> {
  return {
    titleText: "Combined UTXOs",
    amountText: kasLabel(BigInt(combine.amountSompi)),
    fiatText: `Fee ${kasLabel(BigInt(combine.feeSompi))}`,
  };
}

/**
 * `record` as a transfer to oneself of the combined amount. A combine that
 * spends the account's other addresses reads as "received" from the chain data,
 * which knows one own address only.
 */
export function asCombineHistoryRecord(
  record: HistoryRecord,
  combine: CombineRecord,
  usdPrice = 0,
): HistoryRecord {
  const unavailable = { value: null, quality: "unavailable" } as const;
  const usd = sompiToKas(BigInt(combine.amountSompi)) * usdPrice;
  return {
    ...record,
    kind: "self",
    direction: "self",
    amount: {
      value: { raw: combine.amountSompi, decimals: 8, symbol: "KAS" },
      quality: "exact",
    },
    fiat:
      usdPrice > 0 ? { value: { usd }, quality: "approximate" } : unavailable,
    counterparty: unavailable,
    fee: {
      value: { raw: combine.feeSompi, symbol: "KAS" },
      quality: "exact",
    },
  };
}
