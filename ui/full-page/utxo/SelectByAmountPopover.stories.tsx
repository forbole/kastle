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

/** The sample wallet of the list page stories. */
const MATCHES = {
  matchCount: 48,
  availableCount: 50,
  matchTotalLabel: "31.20 KAS",
  smallestLabel: "0.50 KAS",
};

/** Opens on load; the button above reopens it. Type to try the validation. */
const render: Story["render"] = function Render(args) {
  const [isOpen, setIsOpen] = useState(true);
  const [amount, setAmount] = useState(args.amount);
  return (
    <div className="relative h-fit">
      <span onMouseDown={(e) => e.stopPropagation()}>
        <Button variant="gray" size="sm" onClick={() => setIsOpen((v) => !v)}>
          Select small UTXOs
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

/** 48 UTXOs are smaller than 20 KAS. The counts are fixed here; in UtxoListPage they follow the typing. */
export const Default: Story = {
  args: { ...MATCHES, amount: "20" },
  render,
};

/** Nothing typed yet: no message, button dimmed. */
export const Empty: Story = {
  args: { ...MATCHES, amount: "", matchCount: 0, matchTotalLabel: "0.00 KAS" },
  render,
};

/** Zero or not a number: asks for a number above 0. Typing is never blocked. */
export const InvalidInput: Story = {
  args: {
    ...MATCHES,
    amount: "0",
    matchCount: 0,
    matchTotalLabel: "0.00 KAS",
  },
  render,
};

/** No UTXO is that small: names the smallest one, so the user knows what to type. */
export const NoMatch: Story = {
  args: {
    ...MATCHES,
    amount: "0.1",
    matchCount: 0,
    matchTotalLabel: "0.00 KAS",
  },
  render,
};

/** One match can be selected; the list footer then asks for at least 2. */
export const OneMatch: Story = {
  args: {
    ...MATCHES,
    amount: "0.55",
    matchCount: 1,
    matchTotalLabel: "0.50 KAS",
  },
  render,
};

/** Larger than every UTXO: all of them match. This is a valid choice. */
export const AllMatch: Story = {
  args: {
    ...MATCHES,
    amount: "500000",
    matchCount: 50,
    matchTotalLabel: "321,012.80 KAS",
  },
  render,
};
