import type { Meta, StoryObj } from "@storybook/react";
import UtxoListPage from "@/ui/full-page/utxo/UtxoListPage";
import { utxoFullTabFrame } from "@/ui/full-page/utxo/utxoStoryFrame";
import {
  ACCOUNT_NAME,
  ADDRESS_A,
  KAS_PRICE_USD,
  SINGLE_GROUP,
  THREE_SELECTED_IDS,
  TOTAL_KAS_LABEL,
  TOTAL_UTXO_COUNT,
  TWO_ADDRESS_GROUPS,
  TWO_ADDRESS_SELECTED_IDS,
} from "@/ui/full-page/utxo/utxoFixtures";

const meta = {
  title: "Pages/Utxo/Screens/UtxoListPage",
  component: UtxoListPage,
  decorators: [utxoFullTabFrame],
  parameters: {
    layout: "fullscreen",
    viewport: { defaultViewport: "fullscreen" },
  },
  argTypes: {
    onClose: { action: "closed" },
    onReview: { action: "review" },
    onSortChange: { action: "sortChanged" },
    onSelectByAmount: { action: "selectByAmount" },
    onCombineSmall: { action: "combineSmall" },
    onInfo: { action: "info" },
  },
  args: {
    accountName: ACCOUNT_NAME,
    groups: [ADDRESS_A],
    totalUtxoCount: TOTAL_UTXO_COUNT,
    totalLabel: TOTAL_KAS_LABEL,
    kasPriceUsd: KAS_PRICE_USD,
    amountPreviewLabel: "48 of 50 available UTXOs · 31.20 KAS",
    smallUtxoCount: 48,
  },
} satisfies Meta<typeof UtxoListPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Figma E10, E11, E11b, S1. Tap rows, Shift-click for a range, use the Total and group checkboxes, Sort, Select by amount. */
export const Default: Story = {};

/** Figma E11d: ticks on two addresses show the privacy line on Review. */
export const TwoAddresses: Story = {
  args: {
    groups: TWO_ADDRESS_GROUPS,
    initialSelectedIds: TWO_ADDRESS_SELECTED_IDS,
  },
};

/** Preset selection of Figma E11 (three coins, partly ticked group). */
export const ThreeSelected: Story = {
  args: { initialSelectedIds: THREE_SELECTED_IDS },
};

/** Figma S2: one coin, no toolbar. */
export const NothingToCombine: Story = {
  args: {
    groups: [SINGLE_GROUP],
    totalUtxoCount: 1,
    totalLabel: "12.90 KAS",
  },
};

/** Figma S3. */
export const Empty: Story = {
  args: { groups: [], totalUtxoCount: 0, totalLabel: "0 KAS" },
};

/** The card fills a 1920px canvas: rows, footer and text stretch. */
export const Wide: Story = {
  parameters: { isWide: true },
  args: { initialSelectedIds: THREE_SELECTED_IDS },
};
