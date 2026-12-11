import type { Meta, StoryObj } from "@storybook/react";
import UtxoResultPage from "@/ui/full-page/utxo/UtxoResultPage";

const meta = {
  title: "Pages/Utxo/Screens/UtxoResultPage",
  component: UtxoResultPage,
  parameters: {
    layout: "fullscreen",
    viewport: { defaultViewport: "fullscreen" },
  },
  argTypes: {
    onBack: { action: "back" },
    onViewTx: { action: "viewTx" },
    onCopyLogs: { action: "copyLogs" },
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
