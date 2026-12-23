import { useEffect, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react";
import UtxoListPage from "@/ui/full-page/utxo/UtxoListPage";
import type { UtxoSort } from "@/ui/full-page/utxo/SortPopover";
import UtxoResultPage from "@/ui/full-page/utxo/UtxoResultPage";
import UtxoReviewPage from "@/ui/full-page/utxo/UtxoReviewPage";
import { utxoFullTabFrame } from "@/ui/full-page/utxo/utxoStoryFrame";
import {
  ACCOUNT_NAME,
  RAW_DETAILS,
  REVIEW_THREE,
  SINGLE_GROUP,
  THREE_SELECTED_IDS,
  TOTAL_KAS_LABEL,
  TOTAL_UTXO_COUNT,
  TWO_ADDRESS_GROUPS,
  TWO_ADDRESS_SELECTED_IDS,
  formatFiatSample,
  formatKasSample,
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
    onSelectionChange: { action: "selectionChanged" },
    onReview: { action: "review" },
    onSortChange: { action: "sortChanged" },
    onSelectByAmount: { action: "selectByAmount" },
  },
  args: {
    accountName: ACCOUNT_NAME,
    groups: TWO_ADDRESS_GROUPS,
    totalUtxoCount: TOTAL_UTXO_COUNT,
    totalLabel: TOTAL_KAS_LABEL,
    formatKas: formatKasSample,
    formatFiat: formatFiatSample,
  },
} satisfies Meta<typeof UtxoListPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Tap rows, Shift-click for a range, use the Total and group checkboxes, Sort, Select small UTXOs. */
export const Default: Story = {};

/** Ticks on two addresses show the privacy line on Review. */
export const TwoAddresses: Story = {
  args: { initialSelectedIds: TWO_ADDRESS_SELECTED_IDS },
};

/** Preset selection: three coins, partly ticked group. */
export const ThreeSelected: Story = {
  args: { initialSelectedIds: THREE_SELECTED_IDS },
};

/** One coin ticked: the footer asks for at least 2 and Review is disabled. */
export const OneSelected: Story = {
  args: { initialSelectedIds: ["a2"] },
};

/** Three UTXOs under 1 KAS, for the two states below. */
const SMALL_SELECTED_IDS = TWO_ADDRESS_GROUPS.flatMap((g) => g.utxos)
  .filter((u) => !u.status && u.amountValue < 1)
  .slice(0, 3)
  .map((u) => u.id);

/** The parent blocks Review because the fee costs more than the UTXOs are worth. */
export const FeeHigherThanAmount: Story = {
  args: {
    initialSelectedIds: SMALL_SELECTED_IDS,
    isReviewDisabled: true,
    reviewDisabledHint: "Fee is higher than the amount",
    isReviewHintError: true,
  },
};

/** The fee estimate is still loading: Review is blocked for a moment. */
export const EstimatingFee: Story = {
  args: {
    initialSelectedIds: SMALL_SELECTED_IDS,
    isReviewDisabled: true,
    reviewDisabledHint: "Estimating fee…",
  },
};

/** Lists every onSelectionChange payload, oldest first. */
function ReportedIdsDemo(args: React.ComponentProps<typeof UtxoListPage>) {
  const [reports, setReports] = useState<string[]>([]);
  return (
    <>
      <p className="mx-auto mb-3 text-sm text-daintree-400">
        {`Reported ids: ${reports.join(" → ")}`}
      </p>
      <UtxoListPage
        {...args}
        onSelectionChange={(ids) => {
          args.onSelectionChange?.(ids);
          setReports((prev) => [...prev, `[${ids.join(", ")}]`]);
        }}
      />
    </>
  );
}

/** a1 is pending, so it is never reported, not even on load: only a2 and a5 are. */
export const UnavailablePreselected: Story = {
  args: { initialSelectedIds: ["a1", "a2", "a5"] },
  render: (args) => <ReportedIdsDemo {...args} />,
};

/** Every available coin ticked: the Total and group checkboxes are fully ticked. */
export const AllAvailableSelected: Story = {
  args: {
    initialSelectedIds: TWO_ADDRESS_GROUPS.flatMap((g) => g.utxos)
      .filter((u) => !u.status)
      .map((u) => u.id),
  },
};

/** One coin, no toolbar. */
export const NothingToCombine: Story = {
  args: {
    groups: [SINGLE_GROUP],
    totalUtxoCount: 1,
    totalLabel: "12.90 KAS",
  },
};

/** No coins yet. */
export const Empty: Story = {
  args: { groups: [], totalUtxoCount: 0, totalLabel: "0 KAS" },
};

/**
 * Story-only state that chains List, Review and Result so the whole journey
 * can be clicked. Review figures are the fixed sample ones; only the count
 * follows the ticked coins. The bar above picks the result Combine will give.
 */
function FlowDemo(args: React.ComponentProps<typeof UtxoListPage>) {
  const [step, setStep] = useState<"list" | "review" | "combining" | "result">(
    "list",
  );
  const [ids, setIds] = useState<string[]>([]);
  const [outcome, setOutcome] = useState<"success" | "error">("success");
  // The sort the user last picked, handed back so it survives Review then Back.
  const [sort, setSort] = useState<UtxoSort>("newest");
  // Review figures follow the ticked rows; the fee stays a fixed sample.
  const pickedKas = args.groups
    .flatMap((g) => g.utxos)
    .filter((u) => ids.includes(u.id))
    .reduce((sum, u) => sum + u.amountValue, 0);

  useEffect(() => {
    if (step !== "combining") return;
    const timer = setTimeout(() => setStep("result"), 1200);
    return () => clearTimeout(timer);
  }, [step]);

  return (
    <>
      <div className="mx-auto mb-3 flex items-center gap-3 text-sm text-daintree-400">
        Combine will end in:
        {(["success", "error"] as const).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setOutcome(value)}
            className={
              outcome === value ? "font-semibold text-white" : "underline"
            }
          >
            {value === "success" ? "Success" : "Fail"}
          </button>
        ))}
      </div>
      {step === "list" && (
        <UtxoListPage
          {...args}
          initialSelectedIds={ids}
          initialSort={sort}
          onSortChange={(value) => {
            args.onSortChange?.(value);
            setSort(value);
          }}
          onReview={(selectedIds) => {
            setIds(selectedIds);
            setStep("review");
          }}
        />
      )}
      {(step === "review" || step === "combining") && (
        <UtxoReviewPage
          {...REVIEW_THREE}
          amountLabel={`${formatKasSample(pickedKas)} KAS`}
          utxoCountAfter={TOTAL_UTXO_COUNT - ids.length + 1}
          selectedCount={ids.length}
          addressCount={
            args.groups.filter((g) => g.utxos.some((u) => ids.includes(u.id)))
              .length
          }
          rawDetails={RAW_DETAILS}
          state={step === "combining" ? "loading" : "ready"}
          onBack={() => setStep("list")}
          onClose={() => setStep("list")}
          onCombine={() => setStep("combining")}
        />
      )}
      {step === "result" &&
        (outcome === "success" ? (
          <UtxoResultPage
            variant="success"
            combinedCount={ids.length}
            onViewTx={() => undefined}
            onBack={() => {
              setIds([]);
              setStep("list");
            }}
          />
        ) : (
          <UtxoResultPage
            variant="error"
            onRetry={() => setStep("list")}
            onBack={() => {
              setIds([]);
              setStep("list");
            }}
          />
        ))}
    </>
  );
}

/** Click through: tick coins, Review, Combine (Combining…), then the result. Try again and Back return to the list. */
export const Flow: Story = {
  render: (args) => <FlowDemo {...args} />,
};
