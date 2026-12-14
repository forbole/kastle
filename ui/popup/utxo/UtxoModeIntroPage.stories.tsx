import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react";
import UtxoModeIntroPage from "@/ui/popup/utxo/UtxoModeIntroPage";
import WhatIsUtxoSheet from "@/ui/popup/utxo/WhatIsUtxoSheet";

const meta = {
  title: "Popup/Utxo/Screens/UtxoModeIntroPage",
  component: UtxoModeIntroPage,
  decorators: [
    (Story, context) => (
      <div
        className={`relative h-[600px] overflow-hidden bg-icy-blue-950 font-sans ${
          context.parameters.isWide ? "w-[900px]" : "w-[375px]"
        }`}
      >
        <Story />
      </div>
    ),
  ],
  argTypes: {
    onContinue: { action: "viewUtxos" },
    onSecondary: { action: "close" },
  },
} satisfies Meta<typeof UtxoModeIntroPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Figma E9. "What is a UTXO?" opens the explainer sheet. */
export const Default: Story = {
  render: function Render(args) {
    const [isOpen, setIsOpen] = useState(false);
    const [isOn, setIsOn] = useState(true);
    return (
      <>
        <UtxoModeIntroPage {...args} onLearnMore={() => setIsOpen(true)} />
        <WhatIsUtxoSheet
          isOpen={isOpen}
          isUtxoModeOn={isOn}
          onUtxoModeChange={setIsOn}
          onClose={() => setIsOpen(false)}
          onCombine={() => setIsOpen(false)}
        />
      </>
    );
  },
};

/** Same component in a 900px frame: it fills the width. */
export const Wide: Story = { ...Default, parameters: { isWide: true } };
