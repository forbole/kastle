import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import LedgerConnectForSign from "@/components/screens/ledger-connect/LedgerConnectForSign";
import Splash from "@/components/screens/Splash";
import useExtensionUtils from "@/hooks/useExtensionUtils";
import useRpcClientStateful from "@/hooks/useRpcClientStateful";
import { useAccountUtxos } from "@/hooks/utxo/useAccountUtxos";
import { useCombineFlow } from "@/hooks/utxo/useCombineFlow";
import { useUtxoFormat } from "@/hooks/utxo/useUtxoFormat";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import { ConsolidationError, estimateCombine } from "@/lib/consolidate";
import { combineExplorerUrl } from "@/lib/utxo/explorer";
import {
  rawTransactionsText,
  toCombineSummary,
  toRawDetails,
} from "@/lib/utxo/review";
import { smallAvailable, toUtxoGroups } from "@/lib/utxo/rows";
import type { UtxoSort } from "@/ui/full-page/utxo/SortPopover";
import UtxoListPage from "@/ui/full-page/utxo/UtxoListPage";
import UtxoResultPage from "@/ui/full-page/utxo/UtxoResultPage";
import UtxoReviewPage from "@/ui/full-page/utxo/UtxoReviewPage";

const ESTIMATE_DELAY_MS = 300;

type View =
  // isRefused: a review was asked for and there is nothing to review
  | { kind: "list"; isRefused?: boolean }
  // opened for the review of the small UTXOs: waits for the first read
  | { kind: "opening" }
  // the chosen UTXOs are read again and planned
  | { kind: "planning"; isOpening: boolean }
  // the combine runs here too: the button shows it
  | { kind: "review" }
  | {
      kind: "success";
      combinedCount: number;
      resultCount: number;
      explorerUrl: string;
    }
  | { kind: "error"; logs: string };

const copyText = (text: string) =>
  void navigator.clipboard.writeText(text).catch((error: unknown) => {
    console.warn("Could not write to the clipboard", error);
  });

/** The full-tab UTXO list, its review and its result. */
export default function UtxoPage() {
  const { account } = useWalletManager();
  const { networkId } = useRpcClientStateful();
  const { reopenPopup } = useExtensionUtils();
  const format = useUtxoFormat();
  // ?select=small&raw=1: "Raw Details" of the popup's review
  const [query] = useSearchParams();
  const [view, setView] = useState<View>({
    kind: query.get("select") === "small" ? "opening" : "list",
  });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sort, setSort] = useState<UtxoSort>();

  // no reads of its own away from the list: a combine shares the node's rate
  // limit, and the review must not change under the user
  const utxos = useAccountUtxos({
    paused: view.kind !== "list" && view.kind !== "opening",
  });
  const flow = useCombineFlow("tab", utxos);
  const { rows, entries, inUse, virtualDaaScore } = utxos;

  const address = account?.address;
  // undefined while the account or the network is still loading
  const accountKey =
    networkId && address ? `${networkId}:${address}` : undefined;
  // as of the latest render: a combine outlives the render that started it
  const currentKey = useRef(accountKey);
  currentKey.current = accountKey;
  // the account the selection and the view belong to
  const viewedKey = useRef(accountKey);
  const showList = () => {
    viewedKey.current = currentKey.current;
    setSelectedIds([]);
    setView({ kind: "list" });
  };
  // Another account or network: start over on its list. A running combine
  // finishes for the account it started with.
  useEffect(() => {
    if (viewedKey.current === undefined) {
      // the first account to load is the one this page was opened for: its
      // opening stands
      viewedKey.current = accountKey;
    } else if (viewedKey.current !== accountKey && !flow.isRunning) {
      showList();
    }
  }, [accountKey]);

  const { groups, totalUtxoCount, totalLabel } = useMemo(
    () =>
      toUtxoGroups(
        rows ?? [],
        {
          formatKas: format.formatKas,
          formatFiat: format.formatFiat,
          dateOf: utxos.dateOf,
        },
        utxos.addresses,
      ),
    [rows, format.formatKas, format.formatFiat, utxos.dateOf, utxos.addresses],
  );

  const estimate = useFeeEstimate(
    selectedIds,
    entries && address && networkId
      ? {
          entries,
          accountAddresses: utxos.addresses,
          changeAddress: address,
          networkId,
          inUse,
          virtualDaaScore,
        }
      : undefined,
  );

  const review = async (ids: readonly string[] | "small") => {
    setView({ kind: "planning", isOpening: view.kind === "opening" });
    const result = await flow.prepare(ids);
    if (result.kind === "stale") return;
    if (result.kind === "failed") {
      return setView({ kind: "error", logs: result.logs });
    }
    if (result.kind !== "ready") {
      // too few, or worth less than their fee: the list says it of its ticks,
      // which are the ones that were planned, not the ones of an earlier read
      if (ids === "small") setSelectedIds(result.selectedIds);
      return setView({ kind: "list", isRefused: true });
    }
    // what the review shows is what Back shows ticked, and what a retry plans
    setSelectedIds(result.inputIds);
    setView({ kind: "review" });
  };

  useEffect(() => {
    if (view.kind !== "opening" || !rows || !address || !flow.isReady) return;
    // until there is a plan: what a retry plans when the planning fails
    setSelectedIds(smallAvailable(rows, address).map(({ id }) => id));
    void review("small");
  }, [view, rows, address, flow.isReady]);

  const isClosing = useRef(false);
  const combine = async () => {
    const { plan } = flow;
    if (!plan || !networkId) return;
    isClosing.current = false;
    const outcome = await flow.combine();
    if (outcome.kind === "failed") {
      setView({ kind: "error", logs: outcome.logs });
    } else if (outcome.kind === "success") {
      const { combinedCount, resultCount, transactionIds } = outcome;
      setView({
        kind: "success",
        combinedCount,
        resultCount,
        explorerUrl: combineExplorerUrl(
          networkId,
          plan.ownerAddress,
          transactionIds,
        ),
      });
    } else if (isClosing.current) {
      window.close();
    } else if (viewedKey.current !== currentKey.current) {
      flow.reset();
      showList();
    }
  };
  // Back and Close stop a running combine; it ends within a moment, and how it
  // ends decides what shows.
  const onReviewBack = () =>
    flow.isRunning ? flow.cancel() : setView({ kind: "list" });
  const onReviewClose = () => {
    if (!flow.isRunning) return window.close();
    isClosing.current = true;
    flow.cancel();
  };

  const rawDetails = useMemo(
    () => flow.plan && toRawDetails(flow.plan, flow.plan.ownerAddress),
    [flow.plan],
  );
  // built once per failure, so it says what this screen saw
  const readFailure = useMemo(
    () => (utxos.error ? flow.readFailureLogs(utxos.error) : undefined),
    [utxos.error],
  );

  if (view.kind === "success") {
    return (
      <Column>
        <UtxoResultPage
          variant="success"
          combinedCount={view.combinedCount}
          resultCount={view.resultCount}
          onViewTx={() => void browser.tabs.create({ url: view.explorerUrl })}
          onBack={reopenPopup}
        />
      </Column>
    );
  }

  if (view.kind === "error") {
    return (
      <Column>
        <UtxoResultPage
          variant="error"
          onCopyLogs={() => copyText(view.logs)}
          onRetry={() =>
            viewedKey.current === accountKey ? review(selectedIds) : showList()
          }
          onBack={reopenPopup}
        />
      </Column>
    );
  }

  if (view.kind === "review" && flow.plan && rawDetails) {
    if (flow.needsLedgerConnect && !flow.isRunning) {
      return (
        <Column>
          <div className="flex flex-col items-stretch gap-4 rounded-3xl bg-icy-blue-950">
            <LedgerConnectForSign
              showPrevious
              onBack={() => setView({ kind: "list" })}
              onClose={() => window.close()}
            />
          </div>
        </Column>
      );
    }
    const { plan, progress } = flow;
    const transactionCount = plan.transactions.length;
    return (
      <Column>
        <UtxoReviewPage
          {...toCombineSummary(plan, {
            totalCount: flow.totalCount,
            walletAddress: plan.ownerAddress,
            fiatOf: format.fiatOf,
            currencyCode: format.currencyCode,
          })}
          selectedCount={plan.inputCount}
          resultCount={plan.resultCount}
          rawDetails={rawDetails}
          isRawDetailsInitiallyOpen={query.get("raw") === "1"}
          ledger={
            flow.isLedger
              ? { transactionCount, approvalCount: transactionCount }
              : undefined
          }
          state={flow.isRunning ? "loading" : "ready"}
          progress={progress && progress.total > 1 ? progress : undefined}
          onBack={onReviewBack}
          onClose={onReviewClose}
          onCombine={combine}
          onCopyRaw={() => copyText(rawTransactionsText(plan))}
        />
      </Column>
    );
  }

  if (!rows) {
    if (!readFailure || utxos.isLoading) return <Splash />;
    return (
      <Column>
        <UtxoResultPage
          variant="error"
          onCopyLogs={() => copyText(readFailure)}
          onRetry={utxos.reload}
          onBack={reopenPopup}
        />
      </Column>
    );
  }

  const isPlanning = view.kind === "planning";
  if (view.kind === "opening" || (isPlanning && view.isOpening)) {
    return <Splash />;
  }

  const isEstimating = isPlanning || estimate === "running";
  const isTooHigh = !isEstimating && estimate === "too-high";
  return (
    <Column>
      <UtxoListPage
        key={accountKey}
        accountName={account?.name ?? ""}
        groups={groups}
        totalUtxoCount={totalUtxoCount}
        totalLabel={totalLabel}
        formatKas={format.formatKas}
        formatFiat={format.formatFiat}
        initialSelectedIds={selectedIds}
        initialSort={sort}
        isReviewDisabled={isEstimating || isTooHigh}
        reviewDisabledHint={
          isEstimating
            ? "Estimating fee…"
            : isTooHigh
              ? "Fee is higher than the amount"
              : undefined
        }
        isReviewHintError={isTooHigh}
        isBusy={isPlanning}
        keepFooter={view.kind === "list" && view.isRefused}
        onClose={() => window.close()}
        onSelectionChange={setSelectedIds}
        onSortChange={setSort}
        onReview={review}
      />
    </Column>
  );
}

function Column({ children }: { children: React.ReactNode }) {
  return <div className="w-[624px]">{children}</div>;
}

/**
 * Whether the ticked UTXOs cover their fee, from the list already loaded.
 * An estimate that fails for another reason reads "ok": the plan made at Review
 * decides, and says what went wrong.
 */
function useFeeEstimate(
  selected: readonly string[],
  args: Omit<Parameters<typeof estimateCombine>[0], "selected"> | undefined,
): "running" | "too-high" | "ok" {
  // a DAA score tick every 10 s changes no fee: not a reason to estimate again
  const entries = args?.entries;
  const [last, setLast] = useState<{
    selected: readonly string[];
    entries: typeof entries;
    isTooHigh: boolean;
  }>();
  const latest = useRef(args);
  latest.current = args;
  const isNeeded = selected.length >= 2 && !!entries;
  useEffect(() => {
    if (!isNeeded) return;
    let isStale = false;
    const timer = setTimeout(async () => {
      const isTooHigh = await estimateCombine({
        ...latest.current!,
        selected,
      }).then(
        () => false,
        (error: unknown) =>
          error instanceof ConsolidationError &&
          error.code === "fee-exceeds-amount",
      );
      if (!isStale) setLast({ selected, entries, isTooHigh });
    }, ESTIMATE_DELAY_MS);
    return () => {
      isStale = true;
      clearTimeout(timer);
    };
  }, [isNeeded, selected, entries]);
  if (!isNeeded) return "ok";
  // read from what was estimated, not from a flag an effect sets later: Review
  // is never enabled for a selection that has no estimate yet
  if (last?.selected !== selected || last.entries !== entries) return "running";
  return last.isTooHigh ? "too-high" : "ok";
}
