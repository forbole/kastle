// The screens' lib/consolidate, unchanged, with a record of what it did: the
// outcome of the planning-time ownership guard (runConsolidation's own check
// is internal to the module and shows in `rounds`), every plan, every round.
// Local exports shadow the star export.
import * as real from "../../lib/consolidate";
import { getState } from "./stubs";

export * from "../../lib/consolidate";

const errorName = (error: unknown) =>
  error instanceof Error ? error.name : String(error);

export const assertSignerOwnsAddress: typeof real.assertSignerOwnsAddress =
  async (...args) => {
    try {
      await real.assertSignerOwnsAddress(...args);
      getState().guards.push("ok");
    } catch (error) {
      getState().guards.push(errorName(error));
      throw error;
    }
  };

export const planCombine: typeof real.planCombine = async (args) => {
  const plan = await real.planCombine(args);
  getState().plans.push({
    fee: plan.fee.toString(),
    inputCount: plan.inputCount,
    parts: plan.parts.map(({ id, inputKeys, amount, fee }) => ({
      id,
      inputs: inputKeys,
      sompi: amount.toString(),
      fee: fee.toString(),
    })),
  });
  return plan;
};

export const runConsolidation: typeof real.runConsolidation = async (
  ...args
) => {
  try {
    const result = await real.runConsolidation(...args);
    getState().rounds.push({
      submitted: result.submitted,
      rejected: result.rejected,
      feePaid: result.feePaid.toString(),
    });
    return result;
  } catch (error) {
    getState().rounds.push({ error: errorName(error) });
    throw error;
  }
};
