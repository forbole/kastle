import { useLocation, useNavigate } from "react-router-dom";
import React, { useEffect, useRef, useState } from "react";
import Header from "@/components/GeneralHeader.tsx";
import carriageImage from "@/assets/images/carriage.png";
import { IUtxoEntry, sompiToKaspaString, version } from "@/wasm/core/kaspa";
import {
  assertSignerOwnsAddress,
  classifyConsolidation,
  ConsolidationError,
  ConsolidationPlan,
  ConsolidationProgress,
  ConsolidationResult,
  DEFAULT_INPUTS_PER_TRANSACTION,
  describeRound,
  EntryScreen,
  loadLiveEntries,
  planConsolidationRound,
  readUtxoEntries,
  runConsolidation,
  scrubReportText,
  SignerMismatchError,
  SignerUnavailableError,
} from "@/lib/consolidate";
import { useUtxoEntries } from "@/hooks/useKasFeeEstimate";
import useRpcClientStateful from "@/hooks/useRpcClientStateful";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import useKaspaHotWalletSigner from "@/hooks/wallet/useKaspaHotWalletSigner";
import useKaspaLedgerSigner from "@/hooks/wallet/useKaspaLedgerSigner";
import LedgerConnectForSign from "@/components/screens/ledger-connect/LedgerConnectForSign";
import ClipboardCopy from "@/components/dashboard/ClipboardCopy";
import {
  errorText,
  fallbackLogs,
  optimizeLogs,
  OptimizeRunLog,
  readSafely,
} from "@/lib/optimize-logs";

/** The "Copy logs" control, as every surface of this screen shows it. */
function CopyLogs({ text }: { text: string }) {
  return (
    <ClipboardCopy
      textToCopy={text}
      className="flex min-h-[44px] cursor-pointer items-center gap-2"
    >
      <span className="text-sm font-semibold text-icy-blue-400">Copy logs</span>
    </ClipboardCopy>
  );
}

/** One sentence per reason entries stay out of the round. */
export function describeSkipped({
  skippedCovenant,
  skippedImmature,
}: {
  skippedCovenant: number;
  skippedImmature: number;
}): string[] {
  const lines: string[] = [];
  if (skippedCovenant > 0) {
    lines.push(
      skippedCovenant === 1
        ? "1 UTXO carries token state or belongs to another key and stays as it is."
        : `${skippedCovenant.toLocaleString()} UTXOs carry token state or belong to another key and stay as they are.`,
    );
  }
  if (skippedImmature > 0) {
    lines.push(
      skippedImmature === 1
        ? "1 UTXO is a coinbase payout that is not spendable yet and stays out of this round."
        : `${skippedImmature.toLocaleString()} UTXOs are coinbase payouts that are not spendable yet and stay out of this round.`,
    );
  }
  return lines;
}

export const MATURITY_UNKNOWN_NOTE =
  "Coinbase maturity could not be checked, so the node may refuse the round if it includes a payout that is not spendable yet.";

/**
 * Why there is no round to run, true whether or not entries were dropped.
 * `excluded`: the inputs a retry leaves out because an earlier round sent them.
 */
export function describeNoPlan(
  screen: EntryScreen | undefined,
  excluded = 0,
): string {
  const leftOut = screen ? describeSkipped(screen) : [];
  if (excluded > 0) {
    leftOut.push(
      excluded === 1
        ? "1 UTXO is an input of an earlier submitted or unconfirmed transaction and stays out of this round."
        : `${excluded.toLocaleString()} UTXOs are inputs of earlier submitted or unconfirmed transactions and stay out of this round.`,
    );
  }
  if (leftOut.length === 0) {
    return "Your funds already fit in a single transaction.";
  }
  const head =
    screen?.spendable === 0
      ? "No UTXO can be optimized."
      : "The UTXOs this round can spend already fit in a single transaction.";
  return [head, ...leftOut].join(" ");
}

export function OptimizeFundsConfirm({
  entriesBefore,
  entriesAfter,
  transactionCount,
  feeSompi,
  isLedger,
  canConfirm,
  onConfirm,
  skippedCovenant = 0,
  skippedImmature = 0,
  maturityUnknown = false,
}: {
  skippedCovenant?: number;
  skippedImmature?: number;
  maturityUnknown?: boolean;
  entriesBefore: number;
  entriesAfter: number;
  transactionCount: number;
  feeSompi: bigint;
  isLedger: boolean;
  canConfirm: boolean;
  onConfirm: () => void;
}) {
  return (
    <>
      <div className="bg-white/1 flex flex-col gap-4 rounded-lg border border-daintree-700 p-6 text-base">
        <div className="flex items-center justify-between">
          <span className="text-daintree-400">Entries before</span>
          <span className="font-semibold">
            {entriesBefore.toLocaleString()}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-daintree-400">Entries after</span>
          <span className="font-semibold">{entriesAfter.toLocaleString()}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-daintree-400">Transactions</span>
          <span className="font-semibold">
            {transactionCount.toLocaleString()}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-daintree-400">Network fee</span>
          <span className="font-semibold">
            {sompiToKaspaString(feeSompi)} KAS
          </span>
        </div>
        {describeSkipped({ skippedCovenant, skippedImmature }).map((line) => (
          <span key={line} className="text-daintree-400">
            {line}
          </span>
        ))}
        {maturityUnknown && (
          <span className="text-daintree-400">{MATURITY_UNKNOWN_NOTE}</span>
        )}
        {isLedger && (
          <span className="font-semibold text-[#14B8A6]">
            {`${transactionCount} transactions · ${transactionCount} approvals on your Ledger`}
          </span>
        )}
      </div>
      <div className="mt-auto flex flex-col items-center gap-2">
        <button
          onClick={onConfirm}
          disabled={!canConfirm}
          className="flex w-full items-center justify-center rounded-full bg-icy-blue-400 py-4 text-lg font-medium text-white transition-colors hover:bg-icy-blue-600 disabled:bg-daintree-800 disabled:text-[#4B5563]"
        >
          Optimize
        </button>
        <span className="text-daintree-400">
          Your funds stay in this account
        </span>
      </div>
    </>
  );
}

export default function OptimizeFunds() {
  const navigate = useNavigate();
  // a retry from the incomplete screen carries the inputs it already spent
  const spentOutpoints: string[] | undefined =
    useLocation().state?.spentOutpoints;
  const { wallet, account } = useWalletManager();
  const { rpcClient, networkId, isConnected } = useRpcClientStateful();
  const isLedger = wallet?.type === "ledger";
  const hotWalletSigner = useKaspaHotWalletSigner();
  const ledgerSigner = useKaspaLedgerSigner();
  const walletSigner = isLedger ? ledgerSigner : hotWalletSigner;
  const { mutate: revalidateEntries } = useUtxoEntries(account?.address);

  const [entries, setEntries] = useState<IUtxoEntry[]>();
  const [plan, setPlan] = useState<ConsolidationPlan | null>();
  const [planError, setPlanError] = useState<string>();
  // what the plan-error banner's "Copy logs" hands over (lib/optimize-logs)
  const [planLogs, setPlanLogs] = useState<string>();
  // bumped by Retry after a failed plan: re-runs the planning effect
  const [planAttempt, setPlanAttempt] = useState(0);
  const [screened, setScreened] = useState<EntryScreen>();
  const [isRunning, setIsRunningState] = useState(false);
  // read by the address-reset effect, which must not wipe a running round
  const isRunningRef = useRef(false);
  const setIsRunning = (running: boolean) => {
    isRunningRef.current = running;
    setIsRunningState(running);
  };
  const [progress, setProgress] = useState<ConsolidationProgress>({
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
  });
  // logs: what the cancelled screen's "Copy logs" hands over
  const [cancelledEarly, setCancelledEarly] = useState<{
    result: ConsolidationResult;
    logs: string;
  }>();
  // what the current run has seen so far, planning then sweep: every failure
  // surface builds its "Copy logs" from it (lib/optimize-logs)
  const runLog = useRef<OptimizeRunLog>({});
  const [isCanceledUi, setIsCanceledUi] = useState(false);
  const isCanceled = useRef(false);
  const isPlanning = useRef(false);
  // bumped on every account switch: a planning run from an older address
  // finishing late must not overwrite the new one
  const planRun = useRef(0);
  const plannedAddress = useRef(account?.address);
  const hasSigner = !!walletSigner;

  // versions, network and wallet, as this render sees them. Each read is
  // guarded: a throw here must not stop the flow before it can report.
  const runContext = (address: string): OptimizeRunLog => ({
    extensionVersion: readSafely(() => browser.runtime.getManifest().version),
    wasmVersion: readSafely(() => version()),
    networkId,
    rpcUrl: readSafely(() => rpcClient?.url),
    walletType: isLedger ? "ledger" : "hot",
    accountIndex: account?.index,
    // false only once a wallet is loaded: an unset flag means standard
    isLegacyWalletEnabled: wallet
      ? (wallet.isLegacyWalletEnabled ?? false)
      : undefined,
    addressPrefix: readSafely(() => address.split(":")[0]),
    addressTail: readSafely(() => address.slice(-6)),
  });

  // A plan is bound to the address it was planned for: an account switch
  // drops it and plans again for the new address. Declared before the
  // planning effect so both run, in this order, in the same commit.
  // A running round is left alone: wiping it would read "/0" and re-planning
  // would send a Ledger getPublicKey mid-signing. runConsolidation already
  // checked the signer against the plan's address before signing.
  useEffect(() => {
    if (isRunningRef.current) return;
    if (plannedAddress.current === account?.address) return;
    plannedAddress.current = account?.address;
    planRun.current++;
    isPlanning.current = false;
    setPlan(undefined);
    setPlanError(undefined);
    setPlanLogs(undefined);
    setScreened(undefined);
    setEntries(undefined);
    setCancelledEarly(undefined);
    isCanceled.current = false;
    setIsCanceledUi(false);
  }, [account?.address]);

  // Planned once per address, from a revalidation: SWR's cached set predates
  // any earlier round, and the round must spend the entries the confirm step
  // showed, not whatever 5 s revalidation brings back.
  useEffect(() => {
    if (!isConnected || !rpcClient || !account?.address || !networkId) return;
    // the hot signer exists once the wallet loads: wait for it rather than
    // plan unchecked. A Ledger signer needs the device, so plan without it;
    // runConsolidation checks ownership before anything is signed.
    if (!isLedger && !walletSigner) return;
    if (isPlanning.current) return;
    isPlanning.current = true;
    const run = planRun.current;
    const address = account.address;
    // what this run saw: tells a node with no UTXOs, a failed query and a
    // retry whose entries were all spent apart. Its own object, so a late
    // run from an older address never writes into the current one.
    const log: OptimizeRunLog = {
      ...runContext(address),
      stage: walletSigner ? "plan:signer-check" : "plan:utxo-query",
      signerCheck: walletSigner ? undefined : "deferred",
      utxoQuery: "not-run",
      spentOutpointsCount: spentOutpoints?.length ?? 0,
      planThreshold: DEFAULT_INPUTS_PER_TRANSACTION,
    };
    runLog.current = log;
    const fail = (error: unknown) => {
      if (run !== planRun.current) return;
      // unlatch so Retry can plan again; the guard above keeps a late
      // failure from an older address from unlatching a newer run
      isPlanning.current = false;
      const isSignerError =
        error instanceof SignerMismatchError ||
        error instanceof SignerUnavailableError;
      if (log.stage === "plan:signer-check" && isSignerError) {
        log.signerCheck =
          error instanceof SignerMismatchError ? "mismatch" : "unavailable";
      }
      log.code = error instanceof ConsolidationError ? error.code : undefined;
      // a WASM or node error can carry an address; console breadcrumbs reach
      // Sentry, so both copies are scrubbed the way the report is
      const message = isSignerError ? error.message : errorText(error);
      console.error(isSignerError ? error : message);
      // planError first: a null plan without it reads "already fit"
      setPlanError(message);
      setPlanLogs(optimizeLogs("plan", error, log));
      setPlan(null);
    };
    (walletSigner
      ? assertSignerOwnsAddress(walletSigner, address)
      : Promise.resolve()
    )
      .then(async () => {
        if (walletSigner) log.signerCheck = "ok";
        log.stage = "plan:utxo-query";
        const live = await loadLiveEntries(async () => {
          const fetched = await readUtxoEntries(
            async () => {
              log.utxoQuery = "threw";
              const revalidated = await revalidateEntries();
              log.utxoQuery = Array.isArray(revalidated) ? "ok" : "no-data";
              return revalidated;
            },
            // only when SWR gave no answer: one direct read, no retry
            async () => {
              log.utxoFallback = "threw";
              const { entries } = await rpcClient.getUtxosByAddresses([
                address,
              ]);
              log.utxoFallback = Array.isArray(entries) ? "ok" : "no-data";
              return entries;
            },
          );
          log.fetchedCount = fetched.length;
          return fetched;
        }, spentOutpoints);
        log.liveCount = live.length;
        log.stage = "plan:build";
        const { plan: planned, screen } = await planConsolidationRound({
          entries: live,
          changeAddress: address,
          networkId,
          rpcClient,
        });
        if (planned) {
          Object.assign(log, {
            total: planned.transactions.length,
            planFee: readSafely(() => sompiToKaspaString(planned.fee)),
            inputCount: planned.inputCount,
            outputCount: planned.outputCount,
            entriesBefore: live.length - planned.skipped,
            skipped: planned.skipped,
            skippedCovenant: planned.skippedCovenant,
            skippedImmature: planned.skippedImmature,
            maturityUnknown: planned.maturityUnknown,
          } satisfies OptimizeRunLog);
        }
        log.stage = "plan:done";
        if (run !== planRun.current) return;
        setEntries(live);
        setScreened(screen);
        setPlanError(undefined);
        setPlanLogs(undefined);
        setPlan(planned ?? null);
      })
      .catch(fail);
  }, [
    isConnected,
    rpcClient,
    account?.address,
    networkId,
    isLedger,
    hasSigner,
    planAttempt,
  ]);

  const start = async () => {
    if (!plan || !rpcClient || !walletSigner) return;
    setIsRunning(true);
    // the plan's run log, refreshed: the sweep adds to what planning saw
    const log: OptimizeRunLog = {
      ...runLog.current,
      ...runContext(plan.ownerAddress),
      stage: "sweep:signer-check",
    };
    runLog.current = log;
    let result: ConsolidationResult = { ...progress, cancelled: false };
    let error: unknown;
    const startedAt = performance.now();
    try {
      result = await runConsolidation(
        plan.transactions,
        walletSigner,
        rpcClient,
        {
          ownerAddress: plan.ownerAddress,
          isCanceled: () => isCanceled.current,
          onTransaction: (next) => {
            result = { ...next, cancelled: false };
            setProgress(next);
          },
        },
      );
    } catch (caught) {
      error = caught ?? new Error("Signing failed");
    }

    const isSignerError =
      error instanceof SignerMismatchError ||
      error instanceof SignerUnavailableError;
    // runConsolidation throws a signer error only from its ownership check,
    // before anything is signed
    log.stage =
      error === undefined
        ? "sweep:ended"
        : isSignerError
          ? "sweep:signer-check"
          : "sweep:sign-submit";
    // runConsolidation checks ownership first: any other error came after
    // the signer was found to own the planned address. Unavailable means
    // the check could not run, so the answer is unknown, not "no".
    log.signerMatchesPlan =
      error instanceof SignerMismatchError
        ? false
        : error instanceof SignerUnavailableError
          ? undefined
          : true;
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
          : (result.stopReason ??
            (result.cancelled ? "cancelled" : "completed")),
      lastError: result.lastError,
      elapsedMs: Math.round(performance.now() - startedAt),
      slowestSubmitMs: Math.round(result.slowestSubmitMs),
      pacedWaitMs: Math.round(result.pacedWaitMs),
      summary: readSafely(() =>
        describeRound({
          submitted: result.submitted,
          rejected: result.rejected,
          unconfirmed: result.unconfirmed,
          total: plan.transactions.length,
          feePaid: feePaid ?? "?",
          stopReason: result.stopReason,
        }),
      ),
    } satisfies OptimizeRunLog);

    const outcome = classifyConsolidation({
      ...result,
      failed: error !== undefined,
    });
    if (outcome === "success") {
      return navigate("/token-operation-success", {
        state: { op: "optimize" },
      });
    }
    if (outcome === "cancelled-early") {
      setIsRunning(false);
      return setCancelledEarly({
        result,
        logs: optimizeLogs("cancelled", undefined, log),
      });
    }
    // the derivation the signer used (undefined: its key could not be read)
    log.isLegacy = await Promise.resolve()
      .then(() => walletSigner.resolveIsLegacy())
      .catch(() => undefined);
    // built here, once: the failure page copies this exact text, so it shows
    // what this screen saw. A string survives the hash router's history
    // state. optimizeLogs never throws, so the navigate always runs.
    const logs = optimizeLogs("sweep", error, log);
    return navigate(
      { pathname: "/token-operation-failed" },
      {
        state: {
          error,
          op: "optimize",
          submitted: result.submitted,
          rejected: result.rejected,
          unconfirmed: result.unconfirmed,
          stopReason: result.stopReason,
          total: plan.transactions.length,
          feePaid: feePaid ?? "?",
          spentOutpoints: [...(spentOutpoints ?? []), ...result.spentOutpoints],
          lastError: result.lastError && scrubReportText(result.lastError),
          logs,
        },
      },
    );
  };

  const total = plan?.transactions.length ?? 0;
  const done = progress.submitted + progress.rejected + progress.unconfirmed;
  const progressPercentage = total ? (done / total) * 100 : 0;

  // Same connect step the send flow shows (LedgerConfirm): the signer only
  // exists once the device is connected with the Kaspa app open.
  if (isLedger && !walletSigner && !isRunning && !cancelledEarly) {
    return (
      <div className="flex w-[41rem] flex-col items-stretch gap-4 rounded-3xl bg-icy-blue-950">
        <LedgerConnectForSign
          showPrevious={false}
          onClose={() => window.close()}
        />
      </div>
    );
  }

  return (
    <div className="flex w-[41rem] flex-col items-stretch gap-4 rounded-3xl bg-icy-blue-950">
      <div className="no-scrollbar flex h-full flex-col overflow-y-scroll px-10 pb-12 pt-4 text-white">
        <Header
          title="Optimize funds"
          showPrevious={false}
          showClose={!isRunning}
          onClose={() => window.close()}
        />

        <div className="mt-10 flex h-full flex-col gap-10">
          <img
            alt="castle"
            className="aspect-[686/240] w-full max-w-[343px] self-center"
            src={carriageImage}
          />

          {cancelledEarly && (
            <div className="flex flex-col items-center gap-2 text-center">
              <span className="text-xl font-semibold">
                Optimization cancelled
              </span>
              <span className="text-daintree-400">
                Cancelled before the first transaction. Nothing was paid.
              </span>
              <CopyLogs text={cancelledEarly.logs} />
            </div>
          )}

          {!isRunning && !cancelledEarly && plan && entries && (
            <OptimizeFundsConfirm
              entriesBefore={entries.length - plan.skipped}
              entriesAfter={
                entries.length -
                plan.skipped -
                plan.inputCount +
                plan.outputCount
              }
              skippedCovenant={plan.skippedCovenant}
              skippedImmature={plan.skippedImmature}
              maturityUnknown={plan.maturityUnknown}
              transactionCount={total}
              feeSompi={plan.fee}
              isLedger={isLedger}
              canConfirm={!!rpcClient && !!walletSigner}
              onConfirm={start}
            />
          )}

          {!isRunning && !cancelledEarly && plan === null && planError && (
            <div className="flex flex-col items-center gap-2">
              <span
                role="alert"
                className="self-center rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-center text-red-500"
              >
                {planError}
              </span>
              <div className="flex items-center gap-4">
                <button
                  onClick={() => {
                    isPlanning.current = false;
                    setPlanError(undefined);
                    setPlanLogs(undefined);
                    setPlan(undefined);
                    setPlanAttempt((n) => n + 1);
                  }}
                  className="min-h-[44px] rounded-full border border-daintree-400 px-4 text-base font-medium text-white transition-colors hover:bg-icy-blue-600"
                >
                  Retry
                </button>
                {/* never hidden: planLogs is set with planError, and the
                    fallback covers a render that somehow has none */}
                <CopyLogs text={planLogs ?? fallbackLogs("plan", planError)} />
              </div>
            </div>
          )}

          {!isRunning && !cancelledEarly && plan === null && !planError && (
            <span className="self-center text-daintree-400">
              {describeNoPlan(screened, spentOutpoints?.length ?? 0)}
            </span>
          )}

          {!isRunning && plan === undefined && (
            <div
              className="inline-block size-6 animate-spin self-center rounded-full border-[3px] border-current border-t-[#A2F5FF] text-icy-blue-600"
              role="status"
              aria-label="loading"
            ></div>
          )}

          {isRunning && (
            <>
              <div className="bg-white/1 flex flex-col gap-8 rounded-lg border border-daintree-700 p-6">
                <div className="flex items-center gap-1 text-base font-semibold">
                  <span>Optimizing</span>
                  <i className="hn hn-check-circle text-[#14B8A6]"></i>
                  <div className="flex">
                    <span className="text-[#14B8A6]">{done}</span>
                    <span>{`/${total} transactions`}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <div
                    className="flex h-4 w-full overflow-hidden rounded-full bg-daintree-700"
                    role="progressbar"
                  >
                    <div
                      className="flex flex-col justify-center overflow-hidden whitespace-nowrap rounded-full bg-icy-blue-400 text-center text-xs text-white transition duration-500"
                      style={{ width: `${progressPercentage}%` }}
                    ></div>
                  </div>
                  <span className="text-base font-bold">
                    {progressPercentage.toFixed(0)}%
                  </span>
                </div>
                <div className="flex items-center gap-1 text-base">
                  <span>Fee Paid</span>
                  <i className="hn hn-check-circle text-[#14B8A6]"></i>
                  <div className="flex">
                    <span className="text-[#14B8A6]">
                      {sompiToKaspaString(progress.feePaid)}
                    </span>
                    <span>{`/${sompiToKaspaString(plan?.fee ?? 0n)} KAS`}</span>
                  </div>
                </div>
                {(progress.rejected > 0 || progress.unconfirmed > 0) && (
                  <span className="text-daintree-400">
                    {`${progress.submitted} of ${total} transactions ${
                      progress.unconfirmed > 0 ? "accepted by the node" : "sent"
                    } · ${progress.rejected} rejected${
                      progress.unconfirmed > 0
                        ? ` · ${progress.unconfirmed} unconfirmed`
                        : ""
                    }`}
                  </span>
                )}
              </div>

              <div className="mt-auto flex flex-col items-center gap-2">
                <button
                  onClick={() => {
                    isCanceled.current = true;
                    setIsCanceledUi(true);
                  }}
                  className="mt-auto flex w-full items-center justify-center gap-2 rounded-full border border-daintree-400 py-4 text-lg font-medium text-white transition-colors hover:bg-icy-blue-600 disabled:bg-daintree-800 disabled:text-[#4B5563]"
                >
                  {isCanceledUi ? (
                    <div
                      className="inline-block size-6 animate-spin rounded-full border-[3px] border-current border-t-[#A2F5FF] text-icy-blue-600"
                      role="status"
                      aria-label="loading"
                    ></div>
                  ) : (
                    <span>Cancel</span>
                  )}
                </button>
                <span className="text-daintree-400">
                  You can cancel anytime
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
