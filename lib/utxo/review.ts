import type { CombineEstimate, CombinePlan } from "@/lib/consolidate";
import { kasLabel, shortOutpoint, sompiToKas } from "@/lib/utxo/format";
import type { UtxoRawDetailsData } from "@/ui/full-page/utxo/UtxoRawDetails";
import type { UtxoCombineSummaryProps } from "@/ui/general/UtxoCombineSummary";
import { shortAddress } from "@/ui/popup/history/format";

export function toCombineSummary(
  plan: CombineEstimate,
  {
    totalCount,
    walletAddress,
    fiatOf,
    currencyCode,
  }: {
    /** UTXOs the wallet lists before the combine. */
    totalCount: number;
    walletAddress: string;
    /** "$0.02" for an amount in KAS; undefined while the price is not known. */
    fiatOf: (kas: number) => string | undefined;
    currencyCode: string;
  },
): UtxoCombineSummaryProps {
  const feeLabel = kasLabel(plan.fee);
  const feeFiat = fiatOf(sompiToKas(plan.fee));
  return {
    walletAddress,
    amountLabel: kasLabel(plan.amount),
    utxoCountBefore: totalCount,
    utxoCountAfter: totalCount - plan.inputCount + plan.resultCount,
    feeLabel,
    changeLabel: `-${feeLabel}`,
    changeFiatLabel: feeFiat ? `≈ -${feeFiat} ${currencyCode}` : "≈ –",
    addressCount: plan.addressCount,
  };
}

/** Every planned transaction together, so the card matches the page's counts and fee. */
export function toRawDetails(
  plan: CombinePlan,
  ownerAddress: string,
): UtxoRawDetailsData {
  const mass = plan.parts.reduce((sum, part) => sum + part.mass, 0n);
  return {
    inputs: plan.transactions.flatMap((pending) =>
      pending.transaction.inputs.map((input) => {
        const { transactionId, index } = input.previousOutpoint;
        return `${shortOutpoint(transactionId, index)} · ${kasLabel(
          BigInt(input.utxo?.amount ?? 0n),
        )}`;
      }),
    ),
    outputs: plan.parts.map(
      (part) =>
        `${shortAddress(ownerAddress)} (this wallet) · ${kasLabel(
          part.amount - part.fee,
        )}`,
    ),
    feeLabel: kasLabel(plan.fee),
    mass: mass.toLocaleString("en-US"),
  };
}

/** The unsigned transaction as JSON; an array of them when there are several. */
export function rawTransactionsText({
  transactions,
}: Pick<CombinePlan, "transactions">): string {
  const texts = transactions.map((t) => t.serializeToSafeJSON());
  return texts.length === 1 ? texts[0] : `[${texts.join(",")}]`;
}
