import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react";
import Button from "@/ui/general/Button";
import SortPopover, { type UtxoSort } from "@/ui/full-page/utxo/SortPopover";

const meta = {
  title: "Pages/Utxo/Components/SortPopover",
  component: SortPopover,
  decorators: [
    (Story) => (
      <div className="flex h-[400px] w-[544px] items-start justify-end bg-icy-blue-950 p-6 font-sans">
        <Story />
      </div>
    ),
  ],
  parameters: { viewport: { defaultViewport: "fullscreen" } },
} satisfies Meta<typeof SortPopover>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Sort opens under its button. Picking an option applies it and closes; clicking outside closes too. */
export const Default: Story = {
  args: { value: "newest" },
  render: function Render() {
    const [isOpen, setIsOpen] = useState(true);
    const [sort, setSort] = useState<UtxoSort>("newest");
    return (
      <div className="relative h-fit">
        <span onMouseDown={(e) => e.stopPropagation()}>
          <Button
            variant="gray"
            size="sm"
            onClick={() => setIsOpen((v) => !v)}
          >
            Sort
          </Button>
        </span>
        {isOpen && (
          <div className="absolute right-0 top-full z-10 mt-2">
            <SortPopover
              value={sort}
              onChange={(v) => {
                setSort(v);
                setIsOpen(false);
              }}
              onClose={() => setIsOpen(false)}
            />
          </div>
        )}
      </div>
    );
  },
};
