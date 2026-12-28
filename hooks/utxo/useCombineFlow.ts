import { useEffect, useRef, useState } from "react";
import useRpcClientStateful from "@/hooks/useRpcClientStateful";
import type { useAccountUtxos } from "@/hooks/utxo/useAccountUtxos";
import { useCombineSigner } from "@/hooks/utxo/useCombineSigner";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import {
  assertSignerOwnsAddress,
  type CombinePlan,
  ConsolidationError,
  planCombine,
  SignerMismatchError,
  SignerUnavailableError,
} from "@/lib/consolidate";
import {
  errorText,
  optimizeLogs,
  type OptimizeRunLog,
  readSafely,
} from "@/lib/optimize-logs";
import { smallAvailable } from "@/lib/utxo/rows";
import { type CombineOutcome, runCombine } from "@/lib/utxo/run";
import { sompiToKaspaString, version } from "@/wasm/core/kaspa";

export type PrepareResult =
  // inputIds: the UTXOs the plan spends
  | { kind: "ready"; inputIds: string[] }
  // fewer than 2 of the selected UTXOs are left to combine, or they are worth
  // less than their fee. selectedIds: what was asked for, "small" as its UTXOs
  | { kind: "too-few" | "fee-exceeds"; selectedIds: string[] }
  | { kind: "failed"; logs: string }
  // the account or network changed, or reset() was called: nothing to show
  | { kind: "stale" };

/** The one place that plans and runs a combine; the popup and the tab use it. */
export function useCombineFlow(
  surface: "popup" | "tab",
  { readFresh, addresses }: ReturnType<typeof useAccountUtxos>,
): {
  isLedger: boolean;
  needsLedgerConnect: boolean;
  /** What planning needs has loaded. A Ledger plans without its signer. */
  isReady: boolean;
  plan?: CombinePlan;
  /** UTXOs the wallet listed when the plan was made. */
  totalCount: number;
  progress?: { current: number; total: number };
  isRunning: boolean;
  prepare: (selected: readonly string[] | "small") => Promise<PrepareResult>;
  combine: () => Promise<CombineOutcome>;
  cancel: () => void;
  reset: () => void;
  /** The "Copy logs" text of a first UTXO read that failed. */
  readFailureLogs: (error: unknown) => string;
} {
  const { wallet, account } = useWalletManager();
  const { rpcClient, networkId, isConnected } = useRpcClientStateful();
  const { isLedger, signer } = useCombineSigner();
  const address = account?.address;

  const [planned, setPlanned] = useState<{
    plan: CombinePlan;
    networkId: string;
    totalCount: number;
    log: OptimizeRunLog;
  }>();
  const [progress, setProgress] = useState<{
    current: number;
    total: number;
  }>();
  const isCanceled = useRef(false);
  const running = useRef<Promise<CombineOutcome>>();
  // bumped by whatever makes a planning still under way worthless
  const sequence = useRef(0);

  const reset = () => {
    sequence.current++;
    setPlanned(undefined);
  };

  // A plan is bound to its account and network. A running combine is left
  // alone: it holds the plan and the signer it started with.
  useEffect(() => {
    if (!running.current) reset();
  }, [address, networkId]);

  // Nothing more is sent once nobody is watching.
  useEffect(
    () => () => {
      isCanceled.current = true;
      sequence.current++;
    },
    [],
  );

  // Each read is guarded: a throw here must not stop the flow before it can
  // report.
  const runContext = (): OptimizeRunLog => ({
    surface,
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
    addressPrefix: address?.split(":")[0],
    addressTail: address?.slice(-6),
  });

  const planFailure = (error: unknown, log: OptimizeRunLog) => {
    const isMismatch = error instanceof SignerMismatchError;
    if (isMismatch || error instanceof SignerUnavailableError) {
      log.signerCheck = isMismatch ? "mismatch" : "unavailable";
    }
    log.code = error instanceof ConsolidationError ? error.code : undefined;
    // console breadcrumbs reach Sentry: scrubbed the way the report is
    console.error(errorText(error));
    return optimizeLogs("plan", error, log);
  };

  const prepare = async (
    selected: readonly string[] | "small",
  ): Promise<PrepareResult> => {
    const run = ++sequence.current;
    const isStale = () => run !== sequence.current;
    const log: OptimizeRunLog = {
      ...runContext(),
      stage: signer ? "plan:signer-check" : "plan:utxo-query",
      signerCheck: signer ? undefined : "deferred",
      utxoQuery: "not-run",
    };
    setPlanned(undefined);
    let selectedIds: string[] = [];
    try {
      if (!address || !networkId) throw new Error("The wallet is not loaded");
      if (signer) {
        await assertSignerOwnsAddress(signer, address);
        log.signerCheck = "ok";
        log.stage = "plan:utxo-query";
      }
      const fresh = await readFresh(log);
      selectedIds =
        selected === "small"
          ? smallAvailable(fresh.rows, address).map(({ id }) => id)
          : [...selected];
      Object.assign(log, {
        stage: "plan:build",
        fetchedCount: fresh.entries.length,
        spentOutpointsCount: fresh.inUse.length,
        liveCount: fresh.rows.length,
        unsupportedCount: fresh.unsupportedCount,
        selectedCount: selectedIds.length,
      } satisfies OptimizeRunLog);
      const plan = await planCombine({
        entries: fresh.entries,
        selected: selectedIds,
        accountAddresses: addresses,
        changeAddress: address,
        networkId,
        inUse: fresh.inUse,
        virtualDaaScore: fresh.virtualDaaScore,
      });
      if (isStale()) return { kind: "stale" };
      Object.assign(log, {
        stage: "plan:done",
        total: plan.transactions.length,
        planFee: readSafely(() => sompiToKaspaString(plan.fee)),
        inputCount: plan.inputCount,
        outputCount: plan.resultCount,
        entriesBefore: fresh.rows.length,
        droppedCount: plan.dropped,
        addressCount: plan.addressCount,
        selfSweep: plan.spansOtherAddresses,
        maturityUnknown: plan.maturityUnknown,
      } satisfies OptimizeRunLog);
      setPlanned({ plan, networkId, totalCount: fresh.rows.length, log });
      return {
        kind: "ready",
        inputIds: plan.parts.flatMap(({ inputKeys }) => inputKeys),
      };
    } catch (error) {
      if (isStale()) return { kind: "stale" };
      const code = error instanceof ConsolidationError ? error.code : undefined;
      if (code === "too-few-selected") return { kind: "too-few", selectedIds };
      if (code === "fee-exceeds-amount") {
        return { kind: "fee-exceeds", selectedIds };
      }
      return { kind: "failed", logs: planFailure(error, log) };
    }
  };

  const run = async (): Promise<CombineOutcome> => {
    const log: OptimizeRunLog = {
      ...planned?.log,
      ...runContext(),
      stage: "combine:signer-check",
    };
    const fail = (reason: string): CombineOutcome => ({
      kind: "failed",
      logs: optimizeLogs("combine", new Error(reason), log),
    });
    if (!planned || !rpcClient || !signer) {
      return fail("The combine has no plan, node or signer");
    }
    const { plan } = planned;
    const signTx = plan.spansOtherAddresses
      ? signer.signSelfSweep
      : signer.signTx;
    if (!signTx) return fail("This wallet cannot sign for its other addresses");
    return runCombine({
      plan,
      signer: {
        getAddress: () => signer.getAddress(),
        signTx: (transaction) => signTx(transaction),
      },
      rpcClient,
      networkId: planned.networkId,
      log,
      resolveIsLegacy: signer.resolveIsLegacy,
      isCanceled: () => isCanceled.current,
      onProgress: setProgress,
    });
  };

  const combine = () => {
    if (running.current) return running.current;
    isCanceled.current = false;
    setProgress({ current: 1, total: planned?.plan.transactions.length ?? 1 });
    running.current = run().finally(() => {
      running.current = undefined;
      setProgress(undefined);
    });
    return running.current;
  };

  return {
    isLedger,
    needsLedgerConnect: isLedger && !signer,
    isReady:
      isConnected &&
      !!rpcClient &&
      !!address &&
      !!wallet &&
      (isLedger || !!signer),
    plan: planned?.plan,
    totalCount: planned?.totalCount ?? 0,
    progress,
    isRunning: progress !== undefined,
    prepare,
    combine,
    cancel: () => {
      isCanceled.current = true;
    },
    reset,
    readFailureLogs: (error) =>
      planFailure(error, {
        ...runContext(),
        stage: "plan:utxo-query",
        utxoQuery: "threw",
      }),
  };
}
