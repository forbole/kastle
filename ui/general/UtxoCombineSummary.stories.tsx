import type { Meta, StoryObj } from "@storybook/react";
import UtxoCombineSummary from "@/ui/general/UtxoCombineSummary";
import {
  REVIEW_THREE,
  REVIEW_TWO_ADDRESSES,
} from "@/ui/full-page/utxo/utxoFixtures";

const meta = {
  title: "General/UtxoCombineSummary",
  component: UtxoCombineSummary,
  decorators: [
    (Story, context) => (
      <div
        className={`bg-icy-blue-950 p-4 font-sans ${
          context.parameters.isWide ? "w-[900px]" : "w-[343px]"
        }`}
      >
        <Story />
      </div>
    ),
  ],
  args: REVIEW_THREE,
} satisfies Meta<typeof UtxoCombineSummary>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Two addresses add the privacy line. */
export const TwoAddresses: Story = {
  args: { ...REVIEW_TWO_ADDRESSES, addressCount: 2 },
};

/** Same component in a 900px frame: it fills the width. */
export const Wide: Story = { ...Default, parameters: { isWide: true } };
