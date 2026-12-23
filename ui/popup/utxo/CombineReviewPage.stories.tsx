import type { Meta, StoryObj } from "@storybook/react";
import CombineReviewPage from "@/ui/popup/utxo/CombineReviewPage";
import { REVIEW_TWO_ADDRESSES } from "@/ui/full-page/utxo/utxoFixtures";

const meta = {
  title: "Popup/Utxo/Screens/CombineReviewPage",
  component: CombineReviewPage,
  decorators: [
    (Story) => (
      <div className="h-[600px] w-[375px] overflow-hidden bg-icy-blue-950 font-sans">
        <Story />
      </div>
    ),
  ],
  argTypes: {
    onBack: { action: "back" },
    onClose: { action: "closed" },
    onRawDetails: { action: "rawDetails" },
    onCombine: { action: "combine" },
  },
  args: {
    selectedCount: 48,
    isSmallOnly: true,
    walletAddress: "kaspa:qr34sx8m2v0hd7k5n9tq4wz6c3yfj8e2lpa7rgu5dx0s6kh9m45f",
    amountLabel: "31.20 KAS",
    utxoCountBefore: 53,
    utxoCountAfter: 6,
    feeLabel: "0.00062 KAS",
    changeLabel: "-0.00062 KAS",
    changeFiatLabel: "≈ $0.00 USD",
  },
} satisfies Meta<typeof CombineReviewPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Review before combining the small UTXOs. */
export const Default: Story = {};

/** Ledger wallets show the approvals line. */
export const Ledger: Story = {
  args: { ledger: { transactionCount: 1, approvalCount: 1 } },
};

/** Sample numbers only (3 transactions, 3 approvals): shows the plural note. */
export const LedgerSeveralTransactions: Story = {
  args: { ledger: { transactionCount: 3, approvalCount: 3 } },
};

/** Busy state: the button reads "Combining…" and is disabled. */
export const Loading: Story = { args: { state: "loading" } };

/** 200 UTXOs need 3 transactions, so 3 are left and the button reads "Combining (1/3)…". Only the counts are adjusted; the amount and fee stay the 48-UTXO sample. */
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

/** Two addresses add the privacy line; the figures are the five coins of the full-tab sample. */
export const TwoAddresses: Story = {
  args: { ...REVIEW_TWO_ADDRESSES, isSmallOnly: false, addressCount: 2 },
};
