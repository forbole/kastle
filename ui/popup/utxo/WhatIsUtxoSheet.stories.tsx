import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react";
import Button from "@/ui/general/Button";
import WhatIsUtxoSheet from "@/ui/popup/utxo/WhatIsUtxoSheet";

const meta = {
  title: "Popup/Utxo/Components/WhatIsUtxoSheet",
  component: WhatIsUtxoSheet,
  decorators: [
    (Story, context) => (
      <div
        className={`relative h-[600px] overflow-hidden bg-icy-blue-950 p-4 font-sans ${
          context.parameters.isWide ? "w-[900px]" : "w-[375px]"
        }`}
      >
        <Story />
      </div>
    ),
  ],
  argTypes: { onCombine: { action: "combine" } },
} satisfies Meta<typeof WhatIsUtxoSheet>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Open on load. Close it with the scrim or X, reopen with the button; the switch toggles. */
export const Default: Story = {
  args: { isOpen: true, isUtxoModeOn: false },
  render: function Render(args) {
    const [isOpen, setIsOpen] = useState(true);
    const [isOn, setIsOn] = useState(false);
    return (
      <>
        <Button variant="secondary" onClick={() => setIsOpen(true)}>
          What is a UTXO?
        </Button>
        <WhatIsUtxoSheet
          {...args}
          isOpen={isOpen}
          isUtxoModeOn={isOn}
          onUtxoModeChange={setIsOn}
          onClose={() => setIsOpen(false)}
        />
      </>
    );
  },
};

/** Same component in a 900px frame: it fills the width. */
export const Wide: Story = { ...Default, parameters: { isWide: true } };
