import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react";
import UtxoRawDetails from "@/ui/full-page/utxo/UtxoRawDetails";
import { RAW_DETAILS } from "@/ui/full-page/utxo/utxoFixtures";

const meta = {
  title: "Pages/Utxo/Components/UtxoRawDetails",
  component: UtxoRawDetails,
  decorators: [
    (Story) => (
      <div className="w-[544px] bg-icy-blue-900 p-4 font-sans">
        <Story />
      </div>
    ),
  ],
  argTypes: { onCopy: { action: "copy" } },
  args: { isOpen: false, details: RAW_DETAILS },
} satisfies Meta<typeof UtxoRawDetails>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Figma E15e. Click the row to open and close it. */
export const Default: Story = {
  render: function Render(args) {
    const [isOpen, setIsOpen] = useState(args.isOpen);
    return (
      <UtxoRawDetails
        {...args}
        isOpen={isOpen}
        onToggle={() => setIsOpen((v) => !v)}
      />
    );
  },
};

export const Open: Story = {
  args: { isOpen: true },
};
