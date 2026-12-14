import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react";
import Button from "@/ui/general/Button";
import SelectByAmountPopover from "@/ui/full-page/utxo/SelectByAmountPopover";

const meta = {
  title: "Pages/Utxo/Components/SelectByAmountPopover",
  component: SelectByAmountPopover,
  decorators: [
    (Story) => (
      <div className="flex h-[400px] w-[544px] items-start bg-icy-blue-950 p-6 font-sans">
        <Story />
      </div>
    ),
  ],
  parameters: { viewport: { defaultViewport: "fullscreen" } },
  argTypes: { onConfirm: { action: "confirmed" } },
} satisfies Meta<typeof SelectByAmountPopover>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Opens on load; the button above reopens it. Type to try the validation. */
const render: Story["render"] = function Render(args) {
  const [isOpen, setIsOpen] = useState(true);
  const [amount, setAmount] = useState(args.amount);
  return (
    <div className="relative h-fit">
      <span onMouseDown={(e) => e.stopPropagation()}>
        <Button variant="gray" size="sm" onClick={() => setIsOpen((v) => !v)}>
          Select by amount
        </Button>
      </span>
      {isOpen && (
        <div className="absolute left-0 top-full z-10 mt-2">
          <SelectByAmountPopover
            {...args}
            amount={amount}
            onAmountChange={setAmount}
            onConfirm={() => {
              args.onConfirm?.();
              setIsOpen(false);
            }}
            onClose={() => setIsOpen(false)}
          />
        </div>
      )}
    </div>
  );
};

/** The preview line is a prop: the number of UTXOs the amount selects comes from the data layer. */
export const Default: Story = {
  args: {
    amount: "5",
    previewLabel: "48 of 50 available UTXOs · 31.20 KAS",
  },
  render,
};

/** Not a positive number: Confirm is dimmed and the preview is hidden. Typing is never blocked. */
export const InvalidInput: Story = {
  args: { amount: "abc", previewLabel: "48 of 50 available UTXOs · 31.20 KAS" },
  render,
};

/** Empty: same as invalid. */
export const Empty: Story = {
  args: { amount: "", previewLabel: "48 of 50 available UTXOs · 31.20 KAS" },
  render,
};

/** A valid amount that matches no UTXO keeps Confirm dimmed. */
export const NoMatch: Story = {
  args: {
    amount: "0.1",
    previewLabel: "0 of 50 available UTXOs · 0.00 KAS",
    isConfirmDisabled: true,
  },
  render,
};

/** A valid amount above the available KAS shows an error, hides the preview and dims Confirm. */
export const OverBalance: Story = {
  args: {
    amount: "500",
    previewLabel: "50 of 50 available UTXOs · 321,154.20 KAS",
    availableKas: 100,
  },
  render,
};
