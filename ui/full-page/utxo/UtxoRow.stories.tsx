import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react";
import UtxoRow from "@/ui/full-page/utxo/UtxoRow";
import { ADDRESS_A } from "@/ui/full-page/utxo/utxoFixtures";

const meta = {
  title: "Pages/Utxo/Components/UtxoRow",
  component: UtxoRow,
  decorators: [
    (Story) => (
      <div className="w-[544px] overflow-hidden rounded-xl bg-icy-blue-950 p-6 font-sans">
        <div className="overflow-hidden rounded-xl border border-daintree-700">
          <Story />
        </div>
      </div>
    ),
  ],
  parameters: { viewport: { defaultViewport: "fullscreen" } },
  argTypes: { onToggle: { action: "toggled" } },
} satisfies Meta<typeof UtxoRow>;

export default meta;
type Story = StoryObj<typeof meta>;

function Toggling(props: { utxoIndex: number }) {
  const [isSelected, setIsSelected] = useState(false);
  return (
    <UtxoRow
      utxo={ADDRESS_A.utxos[props.utxoIndex]}
      isSelected={isSelected}
      onToggle={() => setIsSelected((v) => !v)}
    />
  );
}

/** Click anywhere on the row to select or deselect. */
export const Default: Story = {
  args: { utxo: ADDRESS_A.utxos[1], isSelected: false },
  render: () => <Toggling utxoIndex={1} />,
};

export const Selected: Story = {
  args: { utxo: ADDRESS_A.utxos[1], isSelected: true },
};

/** Pending, maturing and in-use coins show a badge and cannot be selected. */
export const Locked: Story = {
  args: { utxo: ADDRESS_A.utxos[0], isSelected: false },
  render: () => (
    <div className="flex flex-col">
      {[0, 2, 3].map((i) => (
        <UtxoRow key={i} utxo={ADDRESS_A.utxos[i]} isSelected={false} />
      ))}
    </div>
  ),
};
