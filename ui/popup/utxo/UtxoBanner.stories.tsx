import type { Meta, StoryObj } from "@storybook/react";
import UtxoBanner, { type UtxoBannerProps } from "@/ui/popup/utxo/UtxoBanner";

const meta = {
  title: "Popup/Utxo/Components/UtxoBanner",
  component: UtxoBanner,
  decorators: [
    (Story) => (
      <div className="w-[375px] bg-icy-blue-950 p-4 font-sans">
        <Story />
      </div>
    ),
  ],
  argTypes: {
    onInfo: { action: "info" },
    onCombine: { action: "combine" },
  },
} satisfies Meta<typeof UtxoBanner>;

export default meta;
// The props are a union by state, so stories are typed from the props directly.
type Story = StoryObj<UtxoBannerProps>;

export const Default: Story = { args: { smallUtxoCount: 48 } };

/** One small UTXO reads "1 small UTXO". */
export const One: Story = { args: { smallUtxoCount: 1 } };

/** After a combine: no button, because no `onClose` is passed. */
export const Done: Story = { args: { state: "done", combinedCount: 48 } };

/** With `onClose` passed, the Done button shows. Not in argTypes, so Storybook does not inject it into the other stories. */
export const DoneWithButton: Story = {
  args: { state: "done", combinedCount: 48, onClose: () => undefined },
};
