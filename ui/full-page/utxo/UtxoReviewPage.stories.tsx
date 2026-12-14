import { useEffect, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react";
import UtxoReviewPage from "@/ui/full-page/utxo/UtxoReviewPage";
import { utxoFullTabFrame } from "@/ui/full-page/utxo/utxoStoryFrame";
import {
  RAW_DETAILS,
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

/** Figma E15. Raw Details opens and closes in place (Figma E15e). */
export const Default: Story = {};

/** Figma E15b. */
export const Ledger: Story = { args: { isLedger: true } };

/** Figma E15d: two addresses add the privacy line. */
export const TwoAddresses: Story = {
  args: { ...REVIEW_TWO_ADDRESSES, addressCount: 2 },
};

/** Figma E15c. */
export const Loading: Story = { args: { state: "loading" } };
