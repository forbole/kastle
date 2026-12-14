import type { Meta, StoryObj } from "@storybook/react";
import UtxoResultPage from "@/ui/full-page/utxo/UtxoResultPage";
import { utxoFullTabFrame } from "@/ui/full-page/utxo/utxoStoryFrame";

const meta = {
  title: "Pages/Utxo/Screens/UtxoResultPage",
  component: UtxoResultPage,
  decorators: [utxoFullTabFrame],
  parameters: {
    layout: "fullscreen",
    viewport: { defaultViewport: "fullscreen" },
  },
  argTypes: {
    onBack: { action: "back" },
    onViewTx: { action: "viewTx" },
    onRetry: { action: "retry" },
  },
} satisfies Meta<typeof UtxoResultPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Figma E16. */
export const Success: Story = {
  args: { variant: "success", combinedCount: 3 },
};

/** Figma E17. */
export const Fail: Story = { args: { variant: "error" } };

/** The card fills a 1920px canvas. */
export const Wide: Story = {
  parameters: { isWide: true },
  args: { variant: "success", combinedCount: 3 },
};
