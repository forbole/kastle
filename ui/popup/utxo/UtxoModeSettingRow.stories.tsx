import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react";
import UtxoModeSettingRow from "@/ui/popup/utxo/UtxoModeSettingRow";

const meta = {
  title: "Popup/Utxo/Components/UtxoModeSettingRow",
  component: UtxoModeSettingRow,
  decorators: [
    (Story) => (
      <div className="w-[375px] bg-icy-blue-950 p-4 font-sans">
        <Story />
      </div>
    ),
  ],
  args: { isOn: false },
} satisfies Meta<typeof UtxoModeSettingRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Figma E8. The switch toggles. */
export const Default: Story = {
  render: function Render(args) {
    const [isOn, setIsOn] = useState(args.isOn);
    return <UtxoModeSettingRow isOn={isOn} onChange={setIsOn} />;
  },
};
