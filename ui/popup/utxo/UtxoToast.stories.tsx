import type { Meta, StoryObj } from "@storybook/react";
import UtxoToast from "@/ui/popup/utxo/UtxoToast";

const meta = {
  title: "Popup/Utxo/Components/UtxoToast",
  component: UtxoToast,
  decorators: [
    (Story, context) => (
      <div
        className={`flex min-h-[200px] items-start justify-center bg-icy-blue-950 p-4 font-sans ${
          context.parameters.isWide ? "w-[900px]" : "w-[375px]"
        }`}
      >
        <Story />
      </div>
    ),
  ],
  argTypes: {
    onViewTx: { action: "viewTx" },
    onClose: { action: "close" },
  },
} satisfies Meta<typeof UtxoToast>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Combining: Story = { args: { variant: "combining" } };

export const Combined: Story = {
  args: { variant: "combined", combinedCount: 48 },
};

export const NotCombined: Story = { args: { variant: "notCombined" } };

/** Same component in a 900px frame: it fills the width. */
export const Wide: Story = {
  args: { variant: "combined", combinedCount: 48 },
  parameters: { isWide: true },
};
