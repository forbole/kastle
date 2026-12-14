import type { Meta, StoryObj } from "@storybook/react";
import UtxoTabCard from "@/ui/popup/utxo/UtxoTabCard";

const meta = {
  title: "Popup/Utxo/Components/UtxoTabCard",
  component: UtxoTabCard,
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
  argTypes: { onOpen: { action: "open" } },
} satisfies Meta<typeof UtxoTabCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { utxoCount: 53, totalLabel: "321,154.20 KAS" },
};

export const NothingToCombine: Story = {
  args: { utxoCount: 1, totalLabel: "12.90 KAS" },
};

export const Empty: Story = {
  args: { utxoCount: 0, totalLabel: "0 KAS" },
};

/** Same component in a 900px frame: it fills the width. */
export const Wide: Story = { ...Default, parameters: { isWide: true } };
