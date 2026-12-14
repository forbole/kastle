import type { Meta, StoryObj } from "@storybook/react";
import UtxoBanner from "@/ui/popup/utxo/UtxoBanner";

const meta = {
  title: "Popup/Utxo/Components/UtxoBanner",
  component: UtxoBanner,
  decorators: [
    (Story, context) => (
      <div
        className={`bg-icy-blue-950 p-4 font-sans ${
          context.parameters.isWide ? "w-[900px]" : "w-[375px]"
        }`}
      >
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

/** Same component in a 900px frame: it fills the width. */
export const Wide: Story = { ...Default, parameters: { isWide: true } };
