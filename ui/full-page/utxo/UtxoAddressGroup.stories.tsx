import type { Meta, StoryObj } from "@storybook/react";
import UtxoAddressGroup from "@/ui/full-page/utxo/UtxoAddressGroup";
import UtxoRow from "@/ui/full-page/utxo/UtxoRow";
import { ADDRESS_A } from "@/ui/full-page/utxo/utxoFixtures";

const meta = {
  title: "Pages/Utxo/Components/UtxoAddressGroup",
  component: UtxoAddressGroup,
  decorators: [
    (Story) => (
      <div className="w-[544px] bg-icy-blue-950 p-6 font-sans">
        <Story />
      </div>
    ),
  ],
  parameters: { viewport: { defaultViewport: "fullscreen" } },
  argTypes: { onToggleGroup: { action: "groupToggled" } },
  args: {
    addressLabel: ADDRESS_A.addressLabel,
    utxoCount: ADDRESS_A.utxoCount,
    totalLabel: ADDRESS_A.totalLabel,
    checkboxState: "unchecked",
  },
} satisfies Meta<typeof UtxoAddressGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

const rows = ADDRESS_A.utxos.slice(0, 4);

export const Default: Story = {
  render: (args) => (
    <UtxoAddressGroup {...args}>
      {rows.map((u) => (
        <UtxoRow key={u.id} utxo={u} isSelected={false} />
      ))}
    </UtxoAddressGroup>
  ),
};

/** Some available rows ticked (one of two): the group checkbox shows the partly ticked state. */
export const PartlySelected: Story = {
  args: { checkboxState: "indeterminate" },
  render: (args) => (
    <UtxoAddressGroup {...args}>
      {ADDRESS_A.utxos.slice(0, 5).map((u, i) => (
        <UtxoRow key={u.id} utxo={u} isSelected={i === 1} />
      ))}
    </UtxoAddressGroup>
  ),
};
