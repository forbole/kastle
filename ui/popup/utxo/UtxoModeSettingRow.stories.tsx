import type { Meta, StoryObj } from "@storybook/react";
import { useArgs } from "storybook/preview-api";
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

/** The switch toggles, and the `isOn` control follows it. */
export const Default: Story = {
  render: function Render(args) {
    // Storybook args are the one source of truth, so Controls and clicks agree.
    const [, updateArgs] = useArgs();
    return (
      <UtxoModeSettingRow
        {...args}
        onChange={(isOn) => updateArgs({ isOn })}
      />
    );
  },
};
