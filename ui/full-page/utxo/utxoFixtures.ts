import type { UtxoItem } from "@/ui/full-page/utxo/UtxoRow";

/** Sample data for the stories. Real values come from the data layer. */

export const TOTAL_UTXO_COUNT = 53;
export const TOTAL_KAS_LABEL = "321,154.20 KAS";
export const ACCOUNT_NAME = "FTFinanceHotAccount";

/** Fiat rate implied by the sample numbers (12,482.39 KAS = ≈ $2,496.48). */
export const KAS_PRICE_USD = 0.2;

export interface UtxoGroupFixture {
  addressLabel: string;
  utxoCount: number;
  totalLabel: string;
  utxos: UtxoItem[];
}

/** 43 coins of 0.60 KAS, so the rows add up to the count and total shown for ADDRESS_A. */
const SMALL_ROWS: UtxoItem[] = Array.from({ length: 43 }, (_, i) => {
  const day = 25 - Math.floor(i / 2);
  return {
    id: `s${i + 1}`,
    amount: "0.60",
    amountValue: 0.6,
    fiat: "≈ $0.12",
    date: `Nov ${day}`,
    dateValue: Date.UTC(2026, 10, day, i % 2 === 0 ? 12 : 9),
  };
});

export const ADDRESS_A: UtxoGroupFixture = {
  addressLabel: "kaspa:qr34s…45f",
  utxoCount: 51,
  totalLabel: "321,151.70 KAS",
  utxos: [
    {
      id: "a1",
      amount: "12.90",
      amountValue: 12.9,
      fiat: "≈ $2.58",
      date: "Dec 2",
      dateValue: Date.UTC(2026, 11, 2, 12),
      status: "pending",
    },
    {
      id: "a2",
      amount: "1.32",
      amountValue: 1.32,
      fiat: "≈ $0.26",
      date: "Dec 2",
      dateValue: Date.UTC(2026, 11, 2, 9),
    },
    {
      id: "a3",
      amount: "125.00",
      amountValue: 125,
      fiat: "≈ $25.00",
      date: "Dec 1",
      dateValue: Date.UTC(2026, 11, 1, 12),
      status: "maturing",
    },
    {
      id: "a4",
      amount: "3.50",
      amountValue: 3.5,
      fiat: "≈ $0.70",
      date: "Dec 1",
      dateValue: Date.UTC(2026, 11, 1, 9),
      status: "inUse",
    },
    {
      id: "a5",
      amount: "0.82",
      amountValue: 0.82,
      fiat: "≈ $0.16",
      date: "Nov 30",
      dateValue: Date.UTC(2026, 10, 30, 12),
    },
    {
      id: "a6",
      amount: "12,480.25",
      amountValue: 12480.25,
      fiat: "≈ $2,496.05",
      date: "Nov 30",
      dateValue: Date.UTC(2026, 10, 30, 9),
    },
    {
      id: "a7",
      amount: "0.76",
      amountValue: 0.76,
      fiat: "≈ $0.15",
      date: "Nov 29",
      dateValue: Date.UTC(2026, 10, 29, 12),
    },
    {
      id: "a8",
      amount: "308,501.35",
      amountValue: 308501.35,
      fiat: "≈ $61,700.27",
      date: "Nov 28",
      dateValue: Date.UTC(2026, 10, 28, 12),
    },
    ...SMALL_ROWS,
  ],
};

export const ADDRESS_B: UtxoGroupFixture = {
  addressLabel: "kaspa:qp92m…8kd",
  utxoCount: 2,
  totalLabel: "2.50 KAS",
  utxos: [
    {
      id: "b1",
      amount: "2.00",
      amountValue: 2,
      fiat: "≈ $0.40",
      date: "Nov 27",
      dateValue: Date.UTC(2026, 10, 27, 12),
    },
    {
      id: "b2",
      amount: "0.50",
      amountValue: 0.5,
      fiat: "≈ $0.10",
      date: "Nov 26",
      dateValue: Date.UTC(2026, 10, 26, 12),
    },
  ],
};

/** The single coin of the "nothing to combine" state. */
export const SINGLE_GROUP: UtxoGroupFixture = {
  addressLabel: "kaspa:qr34s…45f",
  utxoCount: 1,
  totalLabel: "12.90 KAS",
  // A plain coin: the row is not pending, so the nothing-to-combine state is the only reason it stays.
  utxos: [{ ...ADDRESS_A.utxos[0], status: undefined }],
};

export const TWO_ADDRESS_GROUPS: UtxoGroupFixture[] = [ADDRESS_A, ADDRESS_B];

/** Review figures: three coins combined. */
export const REVIEW_THREE = {
  walletAddress: "kaspa:qr34sx8m2v0hd7k5n9tq4wz6c3yfj8e2lpa7rgu5dx0s6kh9m45f",
  amountLabel: "12,482.39 KAS",
  utxoCountBefore: 53,
  utxoCountAfter: 51,
  feeLabel: "0.00023 KAS",
  changeLabel: "-0.00023 KAS",
  changeFiatLabel: "≈ $0.00 USD",
  selectedCount: 3,
};

/** Review figures: five coins from two addresses. */
export const REVIEW_TWO_ADDRESSES = {
  ...REVIEW_THREE,
  amountLabel: "12,484.89 KAS",
  utxoCountAfter: 49,
  feeLabel: "0.00035 KAS",
  changeLabel: "-0.00035 KAS",
  selectedCount: 5,
};

/** Sample raw transaction. */
export const RAW_DETAILS = {
  inputs: [
    "4f9a1c…d27e:0 · 12,480.25 KAS",
    "b83e07…19ac:2 · 1.32 KAS",
    "7c10d5…e4f1:1 · 0.82 KAS",
  ],
  outputs: ["kaspa:qr34s…45f (this wallet) · 12,482.38977 KAS"],
  feeLabel: "0.00023 KAS",
  mass: "2,319",
};

/** Sample raw transaction for the five coins of REVIEW_TWO_ADDRESSES (sample hashes and mass). */
export const RAW_DETAILS_TWO_ADDRESSES = {
  inputs: [
    "4f9a1c…d27e:0 · 12,480.25 KAS",
    "b83e07…19ac:2 · 1.32 KAS",
    "7c10d5…e4f1:1 · 0.82 KAS",
    "e51b92…03d8:0 · 2.00 KAS",
    "2a6f4e…b7c3:1 · 0.50 KAS",
  ],
  outputs: ["kaspa:qr34s…45f (this wallet) · 12,484.88965 KAS"],
  feeLabel: "0.00035 KAS",
  mass: "3,497",
};

/** Formatters the parent passes to the list page; sample currency and decimals only. */
export const formatKasSample = (kas: number) =>
  kas.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
export const formatFiatSample = (kas: number) =>
  `≈ $${formatKasSample(kas * KAS_PRICE_USD)}`;

/** Preselected ids: three coins on one address. */
export const THREE_SELECTED_IDS = ["a2", "a5", "a6"];

/** Preselected ids: five coins on two addresses. */
export const TWO_ADDRESS_SELECTED_IDS = ["a2", "a5", "a6", "b1", "b2"];
