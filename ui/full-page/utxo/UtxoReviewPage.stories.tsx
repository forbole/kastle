import { useEffect, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react";
import UtxoReviewPage from "@/ui/full-page/utxo/UtxoReviewPage";
import { utxoFullTabFrame } from "@/ui/full-page/utxo/utxoStoryFrame";
import {
  RAW_DETAILS,
  RAW_DETAILS_TWO_ADDRESSES,
  REVIEW_THREE,
  REVIEW_TWO_ADDRESSES,
} from "@/ui/full-page/utxo/utxoFixtures";

const meta = {
  title: "Pages/Utxo/Screens/UtxoReviewPage",
  component: UtxoReviewPage,
  decorators: [utxoFullTabFrame],
  parameters: {
    layout: "fullscreen",
    viewport: { defaultViewport: "fullscreen" },
  },
  argTypes: {
    onBack: { action: "back" },
    onClose: { action: "closed" },
    onCombine: { action: "combine" },
    onCopyRaw: { action: "copyRaw" },
  },
  args: { ...REVIEW_THREE, rawDetails: RAW_DETAILS },
  // Combine shows "Combining…" for a moment, then the button is back.
  render: function Render(args) {
    const [isBusy, setIsBusy] = useState(false);
    useEffect(() => {
      if (!isBusy) return;
      const timer = setTimeout(() => setIsBusy(false), 1200);
      return () => clearTimeout(timer);
    }, [isBusy]);
    return (
      <UtxoReviewPage
        {...args}
        state={isBusy ? "loading" : args.state}
        onCombine={() => {
          args.onCombine?.();
          setIsBusy(true);
        }}
      />
    );
  },
} satisfies Meta<typeof UtxoReviewPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Raw Details opens and closes in place. */
export const Default: Story = {};

/** Ledger wallets show the approvals line. */
export const Ledger: Story = {
  args: { ledger: { transactionCount: 1, approvalCount: 1 } },
};

/** Sample numbers only (3 transactions, 3 approvals): shows the plural note. */
export const LedgerSeveralTransactions: Story = {
  args: { ledger: { transactionCount: 3, approvalCount: 3 } },
};

/** Two addresses add the privacy line; Raw Details matches the five coins. */
export const TwoAddresses: Story = {
  args: {
    ...REVIEW_TWO_ADDRESSES,
    addressCount: 2,
    rawDetails: RAW_DETAILS_TWO_ADDRESSES,
  },
};

/** Raw Details starts open, showing inputs, outputs, fee and mass. */
export const RawDetailsExpanded: Story = {
  args: { isRawDetailsInitiallyOpen: true },
};

/** Busy state: the button reads "Combining…" and is disabled. */
export const Loading: Story = { args: { state: "loading" } };

/** 200 UTXOs need 3 transactions, so 3 are left and the button reads "Combining (1/3)…". Only the counts are adjusted; the amount, fee and Raw Details stay the 3-UTXO sample. */
export const LoadingSeveralTransactions: Story = {
  args: {
    selectedCount: 200,
    resultCount: 3,
    utxoCountBefore: 205,
    utxoCountAfter: 8,
    state: "loading",
    progress: { current: 1, total: 3 },
  },
};
