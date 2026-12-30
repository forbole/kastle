import { expect, test } from "@playwright/test";
import {
  fromZKasPayment,
  fromZKasPendingSpend,
  fromZKasRow,
  zkasHistoryEntries,
} from "@/lib/history/from-zkas";
import type { ZKasHistory } from "@/lib/zkas/client";
import type { ZKasPaymentRecord } from "@/lib/zkas/payment-journal";

// lib/history/from-zkas: the daemon's rows, pending spends and Kastle's own
// payment record → the shared HistoryRecord and the ZKAS-only sheet lines.

type Row = ZKasHistory["rows"][number];
const TX = (c: string) => c.repeat(32);
const NOV_12 = Date.UTC(2026, 10, 12, 11, 4);

const row = (over: Partial<Row>): Row =>
  ({
    kind: "received",
    txid: TX("aa"),
    amountSompi: 300000000,
    amountSompiExact: "300000000",
    feeSompiExact: "0",
    timestamp: NOV_12,
    ...over,
  }) as Row;

const OPEN = { hidden: false };

test("a coinbase row is money in: receive / in, its amount, and a Coinbase type line", () => {
  const { record, rows } = fromZKasRow(
    row({ kind: "coinbase", txid: TX("c0") }),
    OPEN,
  );
  expect(record).toMatchObject({
    family: "zkas",
    id: `coinbase-${TX("c0")}`,
    txid: TX("c0"),
    kind: "receive",
    direction: "in",
    status: "finalized",
    amount: {
      value: { raw: "300000000", decimals: 8, symbol: "ZKAS" },
      quality: "exact",
    },
    // Nobody sent a coinbase: no counterparty, no fee.
    counterparty: { value: null, quality: "unavailable" },
    fee: { value: null, quality: "unavailable" },
  });
  expect(rows).toEqual([{ label: "Type", value: "Coinbase" }]);
});

test("a received row is in, a sent row is out", () => {
  expect(fromZKasRow(row({ kind: "received" }), OPEN).record).toMatchObject({
    kind: "receive",
    direction: "in",
  });
  expect(
    fromZKasRow(row({ kind: "sent", recipient: "zkas:qto" }), OPEN).record,
  ).toMatchObject({
    kind: "send",
    direction: "out",
    counterparty: { value: { address: "zkas:qto" }, quality: "exact" },
  });
});

test("the daemon's timestamp is already milliseconds: kept as is, never scaled", () => {
  expect(fromZKasRow(row({ timestamp: NOV_12 }), OPEN).record.time).toEqual({
    value: NOV_12,
    quality: "exact",
  });
  // 0 is "no time", not 1970.
  expect(fromZKasRow(row({ timestamp: 0 }), OPEN).record.time).toEqual({
    value: null,
    quality: "unavailable",
  });
  // A payment record's updatedAt is milliseconds too.
  const payment = fromZKasPayment({
    id: "p1",
    status: "submitting",
    txid: TX("ab"),
    updatedAt: NOV_12,
  } as ZKasPaymentRecord);
  expect(payment?.record.time).toEqual({ value: NOV_12, quality: "exact" });
});

test("the shared TX ID row carries the ID: no entry repeats it", () => {
  const received = fromZKasRow(
    row({ kind: "received", recipient: "zkas:qown", daaScore: 7 }),
    OPEN,
  );
  expect(received.record.txid).toBe(TX("aa"));
  expect(received.rows).toEqual([
    { label: "Received at", value: "zkas:qown", isAddress: true },
    { label: "DAA score", value: "7" },
  ]);
  expect(
    fromZKasPendingSpend(
      { txid: TX("cc"), amountSompi: 5, amountSompiExact: "5" },
      0,
      OPEN,
    ).rows,
  ).toEqual([
    {
      label: "Note",
      value: "The input note value may differ from the payment amount.",
    },
  ]);
  expect(
    fromZKasPayment({
      id: "p1",
      status: "uncertain",
      txid: TX("ab"),
      updatedAt: NOV_12,
    } as ZKasPaymentRecord)?.rows,
  ).toEqual([{ label: "Payment", value: "Unresolved" }]);
  expect(
    fromZKasPayment({
      id: "p2",
      status: "preparing",
      updatedAt: NOV_12,
    } as ZKasPaymentRecord)?.rows,
  ).toEqual([{ label: "Payment", value: "Still preparing or interrupted" }]);
});

test("Kastle's own unresolved payment is listed first, once: not again when the daemon already lists its transaction", () => {
  const payment = {
    id: "p1",
    status: "submitting",
    txid: TX("ab"),
    updatedAt: NOV_12,
  } as ZKasPaymentRecord;
  const history = (rows: Row[], pending: string[] = []) =>
    ({
      recoverableHistory: true,
      total: rows.length,
      rows,
      pendingOutgoing: pending.map((txid) => ({
        txid,
        amountSompi: 5,
        amountSompiExact: "5",
      })),
    }) as ZKasHistory;
  const ids = (h: ZKasHistory | undefined) =>
    zkasHistoryEntries(h, payment, OPEN).map((e) => e.record.id);

  // Not listed by the daemon: first.
  expect(ids(history([row({ txid: TX("aa") })]))).toEqual([
    "payment-p1",
    `received-${TX("aa")}`,
  ]);
  // Listed as a confirmed row, or as a pending spend: not repeated.
  expect(ids(history([row({ kind: "sent", txid: TX("ab") })]))).toEqual([
    `sent-${TX("ab")}`,
  ]);
  expect(ids(history([], [TX("ab")]))).toEqual([`pending-${TX("ab")}-0`]);
  // No history at all: the payment alone.
  expect(ids(undefined)).toEqual(["payment-p1"]);
  // A settled payment is not an entry.
  expect(
    zkasHistoryEntries(undefined, { ...payment, status: "success" }, OPEN),
  ).toEqual([]);
});

// ZKAS is pegged 1:1 to KAS: the adapter values amounts at the KAS price.
test("rows and pending spends carry fiat at the given price; none when hidden, unpriced or for Kastle's own payment", () => {
  const PRICED = { hidden: false, usdPrice: 0.1 };
  const NONE = { value: null, quality: "unavailable" };
  // 3 ZKAS at $0.1.
  expect(fromZKasRow(row({}), PRICED).record.fiat).toEqual({
    value: { usd: expect.closeTo(0.3, 10) },
    quality: "approximate",
  });
  expect(
    fromZKasPendingSpend(
      { txid: TX("bb"), amountSompi: 50000000, amountSompiExact: "50000000" },
      0,
      PRICED,
    ).record.fiat,
  ).toEqual({
    value: { usd: expect.closeTo(0.05, 10) },
    quality: "approximate",
  });
  expect(
    fromZKasRow(row({}), { hidden: true, usdPrice: 0.1 }).record.fiat,
  ).toEqual(NONE);
  expect(fromZKasRow(row({}), OPEN).record.fiat).toEqual(NONE);
  expect(
    fromZKasRow(row({}), { hidden: false, usdPrice: 0 }).record.fiat,
  ).toEqual(NONE);
  const [own] = zkasHistoryEntries(
    undefined,
    {
      status: "uncertain",
      txid: TX("dd"),
      updatedAt: NOV_12,
    } as unknown as ZKasPaymentRecord,
    PRICED,
  );
  expect(own.record.fiat).toEqual(NONE);
});
