import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react";
import UtxoModeIntroPage from "@/ui/popup/utxo/UtxoModeIntroPage";
import WhatIsUtxoSheet from "@/ui/popup/utxo/WhatIsUtxoSheet";

const meta = {
  title: "Popup/Utxo/Screens/UtxoModeIntroPage",
  component: UtxoModeIntroPage,
  decorators: [
    (Story) => (
      <div className="relative h-[600px] w-[375px] overflow-hidden bg-icy-blue-950 font-sans">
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

/** "What is a UTXO?" opens the explainer sheet. */
export const Default: Story = {
  render: function Render(args) {
    const [isOpen, setIsOpen] = useState(false);
    const [isOn, setIsOn] = useState(true);
    const [isDismissed, setIsDismissed] = useState(false);
    if (isDismissed)
      return (
        <div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-daintree-400">
          <p>Screen dismissed (story only)</p>
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              setIsOn(true);
              setIsDismissed(false);
            }}
            className="font-semibold text-icy-blue-400"
          >
            Show again
          </button>
        </div>
      );
    return (
      <>
        <UtxoModeIntroPage
          {...args}
          onLearnMore={() => setIsOpen(true)}
          onContinue={() => {
            args.onContinue?.();
            setIsDismissed(true);
          }}
          onSecondary={() => {
            args.onSecondary?.();
            setIsDismissed(true);
          }}
        />
        <WhatIsUtxoSheet
          isOpen={isOpen}
          isUtxoModeOn={isOn}
          onUtxoModeChange={(on) => {
            setIsOn(on);
            // The intro says "UTXO mode is on", so turning it off leaves the intro (story only).
            if (!on) {
              setIsOpen(false);
              setIsDismissed(true);
            }
          }}
          onClose={() => setIsOpen(false)}
          onCombine={() => setIsOpen(false)}
        />
      </>
    );
  },
};
