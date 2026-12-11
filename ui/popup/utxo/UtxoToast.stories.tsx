import type { Meta, StoryObj } from "@storybook/react";
import UtxoToast from "@/ui/popup/utxo/UtxoToast";

const meta = {
  title: "Popup/Utxo/Components/UtxoToast",
  component: UtxoToast,
  decorators: [
    (Story) => (
      <div className="flex min-h-[200px] w-[375px] items-start justify-center bg-icy-blue-950 p-4 font-sans">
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
