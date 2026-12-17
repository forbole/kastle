import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react";
import UtxoToast, { type UtxoToastProps } from "@/ui/popup/utxo/UtxoToast";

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
// The props are a union by variant, so stories are typed from the props directly.
type Story = StoryObj<UtxoToastProps>;

export const Combining: Story = { args: { variant: "combining" } };

export const Combined: Story = {
  args: { variant: "combined", combinedCount: 48 },
};

/** The cross dismisses the toast; "Show again" brings it back. */
export const NotCombined: Story = {
  args: { variant: "notCombined" },
  render: function Render(args: UtxoToastProps) {
    const [isVisible, setIsVisible] = useState(true);
    if (!isVisible)
      return (
        <button
          type="button"
          onClick={() => setIsVisible(true)}
          className="text-sm font-semibold text-icy-blue-400"
        >
          Show again
        </button>
      );
    return (
      <UtxoToast
        {...args}
        onClose={() => {
          args.onClose?.();
          setIsVisible(false);
        }}
      />
    );
  },
};
