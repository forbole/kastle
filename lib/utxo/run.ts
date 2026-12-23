import { type RpcClient, sompiToKaspaString } from "@/wasm/core/kaspa";
import {
  classifyConsolidation,
  type CombinePlan,
  type ConsolidationResult,
  describeRound,
  runConsolidation,
  SignerMismatchError,
  SignerUnavailableError,
  type SweepClock,
} from "@/lib/consolidate";
import {
  errorText,
  optimizeLogs,
  type OptimizeRunLog,
  readSafely,
} from "@/lib/optimize-logs";
import { addCombineRecord } from "@/lib/utxo/combine-history";
import { addInFlight } from "@/lib/utxo/in-flight";
import { clearUtxoOverviewCache } from "@/lib/utxo/overview";
import type { IWalletWithGetAddress } from "@/lib/wallet/wallet-interface";

export type CombineOutcome =
  // every transaction was accepted
  | {
      kind: "success";
      combinedCount: number;
      resultCount: number;
      transactionIds: string[];
    }
  // cancelled before anything was sent
  | { kind: "cancelled-early" }
  // anything else, a combine that landed in part included
  | { kind: "failed"; logs: string };

/**
 * Signs and sends a planned combine through runConsolidation and says how it
 * ended. What goes out is recorded transaction by transaction: its inputs stay
 * out of the next combine until the node stops listing them, and the KAS
 * history can name it. A run whose inputs cannot be stored stops; when nothing
 * was left to send it is as complete as any other. Never throws.
 */
export async function runCombine({
  plan,
  signer,
  rpcClient,
  networkId,
  log,
  resolveIsLegacy,
  isCanceled,
  onProgress,
  clock,
}: {
  plan: CombinePlan;
  signer: Pick<IWalletWithGetAddress, "signTx" | "getAddress">;
  rpcClient: Pick<RpcClient, "submitTransaction"> &
    Partial<Pick<RpcClient, "isConnected" | "connect">>;
  networkId: string;
  // filled as the run goes
  log: OptimizeRunLog;
  // the derivation the signer used, for the log of a failed run
  resolveIsLegacy?: () => Promise<boolean>;
  isCanceled: () => boolean;
  onProgress: (progress: { current: number; total: number }) => void;
  clock?: SweepClock;
}): Promise<CombineOutcome> {
  const { ownerAddress, parts } = plan;
  const total = plan.transactions.length;
  onProgress({ current: 1, total });
  log.stage = "combine:sign-submit";

  // the history and the cache, one write after the other; a failed one never
  // stops the combine
  let writes: Promise<unknown> = Promise.resolve();
  const record = (write: () => Promise<void>) => {
    writes = writes.then(write).catch((error: unknown) => {
      // console breadcrumbs reach Sentry: scrubbed
      console.warn("Could not record a combine transaction", errorText(error));
    });
  };

  let result: ConsolidationResult = {
    submitted: 0,
    rejected: 0,
    unconfirmed: 0,
    submitTimeouts: 0,
    feePaid: 0n,
    spentOutpoints: [],
    transactionIds: [],
    unconfirmedTransactionIds: [],
    slowestSubmitMs: 0,
    pacedWaitMs: 0,
    cancelled: false,
  };
  let error: unknown;
  const startedAt = performance.now();
  try {
    result = await runConsolidation(plan.transactions, signer, rpcClient, {
      ownerAddress,
      isCanceled,
      clock,
      quarantine: (inputKeys, state) =>
        addInFlight(networkId, ownerAddress, inputKeys, state),
      onTransaction: (next) => {
        const done = next.submitted + next.rejected + next.unconfirmed;
        // reported once per transaction, in the plan's order
        const part = parts[done - 1];
        if (next.rejected === result.rejected) {
          const at = Date.now();
          record(() =>
            addCombineRecord({
              txid: part.id,
              networkId,
              address: ownerAddress,
              combinedCount: part.inputKeys.length,
              amountSompi: part.amount.toString(),
              feeSompi: part.fee.toString(),
              at,
            }),
          );
        }
        result = { ...next, cancelled: false };
        onProgress({ current: Math.min(done + 1, total), total });
      },
    });
  } catch (caught) {
    error = caught ?? new Error("Signing failed");
  }

  const isMismatch = error instanceof SignerMismatchError;
  const isUnavailable = error instanceof SignerUnavailableError;
  // runConsolidation throws these two only from its ownership check, before
  // anything is signed; any other error came after the check passed
  log.stage =
    error === undefined
      ? "combine:ended"
      : isMismatch || isUnavailable
        ? "combine:signer-check"
        : "combine:sign-submit";
  log.signerMatchesPlan = isUnavailable ? undefined : !isMismatch;
  const feePaid = readSafely(() => sompiToKaspaString(result.feePaid));
  Object.assign(log, {
    submitted: result.submitted,
    rejected: result.rejected,
    unconfirmed: result.unconfirmed,
    submitTimeouts: result.submitTimeouts,
    feePaid,
    cancelled: result.cancelled,
    stopReason:
      error !== undefined
        ? "error"
        : (result.stopReason ?? (result.cancelled ? "cancelled" : "completed")),
    lastError: result.lastError,
    elapsedMs: Math.round(performance.now() - startedAt),
    slowestSubmitMs: Math.round(result.slowestSubmitMs),
    pacedWaitMs: Math.round(result.pacedWaitMs),
    summary: readSafely(() =>
      describeRound({
        submitted: result.submitted,
        rejected: result.rejected,
        unconfirmed: result.unconfirmed,
        total,
        feePaid: feePaid ?? "?",
        stopReason: result.stopReason,
        quarantineFailed: result.quarantineFailed,
      }),
    ),
  } satisfies OptimizeRunLog);

  // recorded before the outcome shows: the history and Home read them
  record(() => clearUtxoOverviewCache(networkId, ownerAddress));
  await writes;

  const outcome = classifyConsolidation({
    ...result,
    failed: error !== undefined,
  });
  if (outcome === "success") {
    // a success has no report to say it in
    if (result.quarantineFailed) console.warn(result.lastError);
    return {
      kind: "success",
      combinedCount: plan.inputCount,
      resultCount: plan.resultCount,
      transactionIds: result.transactionIds,
    };
  }
  if (outcome === "cancelled-early") return { kind: "cancelled-early" };
  log.isLegacy = await Promise.resolve()
    .then(() => resolveIsLegacy?.())
    .catch(() => undefined);
  return {
    kind: "failed",
    logs: optimizeLogs(result.cancelled ? "cancelled" : "combine", error, log),
  };
}
