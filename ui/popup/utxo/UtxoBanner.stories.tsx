import type { Meta, StoryObj } from "@storybook/react";
import UtxoBanner from "@/ui/popup/utxo/UtxoBanner";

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
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { smallUtxoCount: 48 } };

/** One small UTXO reads "1 small UTXO". */
export const One: Story = { args: { smallUtxoCount: 1 } };

/** After a combine: no Combine button. Copy is a placeholder until confirmed. */
export const Done: Story = { args: { smallUtxoCount: 0, state: "done" } };
