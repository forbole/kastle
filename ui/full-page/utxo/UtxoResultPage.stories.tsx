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
    // onCopyLogs is left out on purpose: an argTypes action is injected into every
    // story, which would show "Copy logs" on Fail. FailWithCopyLogs passes it itself.
  },
} satisfies Meta<typeof UtxoResultPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The combine went through. */
export const Success: Story = {
  args: { variant: "success", combinedCount: 3 },
};

/** The combine failed; the KAS is still in the wallet. */
export const Fail: Story = { args: { variant: "error" } };

/** With a log handler wired, "Copy logs" shows under the message. */
export const FailWithCopyLogs: Story = {
  args: { variant: "error", onCopyLogs: () => undefined },
};
