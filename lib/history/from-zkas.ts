// ZKas adapter: the daemon's history rows, its pending spends and Kastle's
// own unresolved payment → the shared HistoryRecord, plus the lines only ZKas
// reports for the detail sheet.
import type { HistoryRecord } from "@/lib/history/types";
import type { ZKasHistory } from "@/lib/zkas/client";
import type { ZKasPaymentRecord } from "@/lib/zkas/payment-journal";
import { formatZkasAmount } from "@/lib/zkas/amount";
import { historyDetailLabels } from "@/lib/zkas/history-detail";
import { approxFiat } from "@/lib/history/fiat";

type Row = ZKasHistory["rows"][number];
type PendingSpend = NonNullable<ZKasHistory["pendingOutgoing"]>[number];

export type ZKasHistoryEntry = {
  record: HistoryRecord;
  /** Detail-sheet lines after TX ID: only what the shared rows do not say. */
  rows: { label: string; value: string; isAddress?: boolean }[];
};

const NONE = { value: null, quality: "unavailable" } as const;

const SYMBOL = "ZKAS";
const DECIMALS = 8;

const amount = (
  sompi: string | undefined,
  hidden: boolean,
  quality: "exact" | "approximate" = "exact",
): HistoryRecord["amount"] =>
  hidden || sompi === undefined
    ? NONE
    : { value: { raw: sompi, decimals: DECIMALS, symbol: SYMBOL }, quality };

type Opts = {
  hidden: boolean;
  /** USD per ZKAS: the KAS price, as ZKAS is pegged 1:1 to KAS. */
  usdPrice?: number;
};

// Fiat of a shown amount at the current price, hence approximate; none while
// balances are hidden.
const fiat = (sompi: string | undefined, { hidden, usdPrice }: Opts) =>
  hidden ? NONE : approxFiat(sompi, DECIMALS, usdPrice);

const base = (
  over: Pick<
    HistoryRecord,
    "id" | "txid" | "kind" | "direction" | "amount" | "status"
  > &
    Partial<HistoryRecord>,
): HistoryRecord => ({
  family: "zkas",
  kasLeg: NONE,
  fiat: NONE,
  time: NONE,
  counterparty: NONE,
  fee: NONE,
  // No ZKas explorer.
  explorer: null,
  ...over,
});

/** A row the daemon reports: sent, or received / coinbase. */
export function fromZKasRow(row: Row, opts: Opts): ZKasHistoryEntry {
  const { hidden } = opts;
  const sent = row.kind === "sent";
  const labels = historyDetailLabels(row);
  const feeKnown = !(
    row.feeKnown === false ||
    (row.feeKnown === undefined && row.feeSompiExact === "0")
  );
  const rows: ZKasHistoryEntry["rows"] = [];
  if (row.kind === "coinbase") rows.push({ label: "Type", value: "Coinbase" });
  if (sent && labels.amount !== "Amount")
    rows.push({ label: "Amount reported as", value: labels.amount });
  if (sent && feeKnown && !hidden)
    rows.push({
      label: "Fee",
      value: `${formatZkasAmount(BigInt(row.feeSompiExact))} ${SYMBOL}`,
    });
  // A received row's recipient is this wallet's own address, not a sender.
  if (!sent && row.recipient)
    rows.push({
      label: labels.recipient,
      value: row.recipient,
      isAddress: true,
    });
  if (labels.firstRecipientOnly)
    rows.push({
      label: "Note",
      value:
        "A payment with multiple outputs may show only its first recipient.",
    });
  if (row.daaScore !== undefined)
    rows.push({ label: "DAA score", value: String(row.daaScore) });
  if (row.memo) rows.push({ label: "Memo", value: row.memo });
  return {
    record: base({
      id: `${row.kind}-${row.txid}`,
      txid: row.txid,
      kind: sent ? "send" : "receive",
      direction: sent ? "out" : "in",
      amount: amount(row.amountSompiExact, hidden),
      fiat: fiat(row.amountSompiExact, opts),
      time:
        row.timestamp > 0 && Number.isFinite(row.timestamp)
          ? { value: row.timestamp, quality: "exact" }
          : NONE,
      counterparty:
        sent && row.recipient
          ? { value: { address: row.recipient }, quality: "exact" }
          : NONE,
      fee:
        sent && feeKnown && !hidden
          ? {
              value: { raw: row.feeSompiExact, symbol: SYMBOL },
              quality: "exact",
            }
          : NONE,
      // Reported rows are in the chain; spends still out are pendingOutgoing.
      status: "finalized",
    }),
    rows,
  };
}

/** A spend the daemon has broadcast but not seen confirmed. */
export function fromZKasPendingSpend(
  spend: PendingSpend,
  index: number,
  opts: Opts,
): ZKasHistoryEntry {
  const { hidden } = opts;
  return {
    record: base({
      id: `pending-${spend.txid}-${index}`,
      txid: spend.txid,
      kind: "send",
      direction: "out",
      // The input note's value, which may differ from what was paid.
      amount: amount(spend.amountSompiExact, hidden, "approximate"),
      fiat: fiat(spend.amountSompiExact, opts),
      status: "pending",
    }),
    rows: [
      {
        label: "Note",
        value: "The input note value may differ from the payment amount.",
      },
    ],
  };
}

const PAYMENT_STATE: Record<
  Exclude<ZKasPaymentRecord["status"], "success">,
  string
> = {
  preparing: "Still preparing or interrupted",
  submitting: "Possibly being submitted",
  uncertain: "Unresolved",
};

/** Kastle's own payment whose outcome is not known yet. */
export function fromZKasPayment(
  payment: ZKasPaymentRecord,
): ZKasHistoryEntry | null {
  if (payment.status === "success") return null;
  return {
    record: base({
      id: `payment-${payment.id}`,
      txid: payment.txid ?? null,
      kind: "send",
      direction: "out",
      amount: NONE,
      time:
        payment.updatedAt > 0
          ? { value: payment.updatedAt, quality: "exact" }
          : NONE,
      status: "pending",
    }),
    rows: [{ label: "Payment", value: PAYMENT_STATE[payment.status] }],
  };
}

/**
 * Everything the History tab lists: Kastle's unresolved payment first (unless
 * the daemon already lists its transaction), then pending spends, then the
 * daemon's rows.
 */
export function zkasHistoryEntries(
  history: ZKasHistory | undefined,
  payment: ZKasPaymentRecord | null | undefined,
  opts: Opts,
): ZKasHistoryEntry[] {
  const pending = (history?.pendingOutgoing ?? []).map((spend, index) =>
    fromZKasPendingSpend(spend, index, opts),
  );
  const rows = (history?.rows ?? []).map((row) => fromZKasRow(row, opts));
  const own = payment ? fromZKasPayment(payment) : null;
  const listed = new Set([...pending, ...rows].map((e) => e.record.txid));
  return [
    ...(own && !(own.record.txid && listed.has(own.record.txid)) ? [own] : []),
    ...pending,
    ...rows,
  ];
}
