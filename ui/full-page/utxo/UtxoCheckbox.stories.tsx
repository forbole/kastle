import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react";
import UtxoCheckbox, {
  type UtxoCheckboxState,
} from "@/ui/full-page/utxo/UtxoCheckbox";

const meta = {
  title: "Pages/Utxo/Components/UtxoCheckbox",
  component: UtxoCheckbox,
  decorators: [
    (Story) => (
      <div className="bg-icy-blue-950 p-6 font-sans">
        <Story />
      </div>
    ),
  ],
  parameters: { viewport: { defaultViewport: "fullscreen" } },
} satisfies Meta<typeof UtxoCheckbox>;

export default meta;
type Story = StoryObj<typeof meta>;

function Interactive({
  initial,
  label,
}: {
  initial: UtxoCheckboxState;
  label: string;
}) {
  const [state, setState] = useState(initial);
  return (
    <div className="flex items-center gap-3 text-sm text-daintree-400">
      <UtxoCheckbox
        label={label}
        state={state}
        onChange={() => setState(state === "checked" ? "unchecked" : "checked")}
      />
      {label}
    </div>
  );
}

/** All four states. Unchecked, checked and indeterminate toggle on click; disabled does not. */
export const Default: Story = {
  args: { state: "unchecked", label: "Unchecked" },
  render: () => (
    <div className="flex flex-col gap-4">
      <Interactive initial="unchecked" label="Unchecked" />
      <Interactive initial="checked" label="Checked" />
      <Interactive initial="indeterminate" label="Indeterminate" />
      <div className="flex items-center gap-3 text-sm text-daintree-400">
        <UtxoCheckbox state="unchecked" label="Disabled" isDisabled />
        Disabled
      </div>
    </div>
  ),
};
