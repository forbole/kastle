import { useEffect, useRef } from "react";
import toast from "react-hot-toast";
import { useNavigate } from "react-router-dom";
import LedgerConnectForSign from "@/components/screens/ledger-connect/LedgerConnectForSign";
import Splash from "@/components/screens/Splash";
import useRpcClientStateful from "@/hooks/useRpcClientStateful";
import { useAccountUtxos } from "@/hooks/utxo/useAccountUtxos";
import { useCombineFlow } from "@/hooks/utxo/useCombineFlow";
import { useUtxoFormat } from "@/hooks/utxo/useUtxoFormat";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import { doneBannerKey, setDoneBanner } from "@/lib/utxo/done-banner";
import { combineExplorerUrl } from "@/lib/utxo/explorer";
import { openUtxoPage } from "@/lib/utxo/open-page";
import { toCombineSummary } from "@/lib/utxo/review";
import PageHeader from "@/ui/general/PageHeader";
import CombineReviewPage from "@/ui/popup/utxo/CombineReviewPage";
import UtxoToast from "@/ui/popup/utxo/UtxoToast";

const PILL_ID = "utxo-combine";
// The pill has no exit animation: by default it would stay up for another
// second after it is closed. 1 ms: the library takes 0 for "not set".
const PILL = { id: PILL_ID, removeDelay: 1 };

const showNotCombined = () =>
  toast.custom(
    <UtxoToast variant="notCombined" onClose={() => toast.dismiss(PILL_ID)} />,
    { ...PILL, duration: Infinity },
  );

/** Popup: combines the small UTXOs of the account's own address. */
export default function UtxoCombine() {
  const navigate = useNavigate();
  const { account } = useWalletManager();
  const { networkId } = useRpcClientStateful();
  const format = useUtxoFormat();
  // reads the node once, to plan: the review must not change under the user
  const flow = useCombineFlow("popup", useAccountUtxos({ paused: true }));
  const { plan, progress, isRunning } = flow;
  const goHome = () => navigate("/dashboard");
  // as of the latest render: a combine outlives the render that started it
  const current = useRef<{ address?: string; networkId?: string }>({});
  current.current = { address: account?.address, networkId };

  // how the last combine ended is said and done
  useEffect(() => toast.dismiss(PILL_ID), []);

  const hasPlan = !!plan;
  useEffect(() => {
    // a reconnect in the middle of a review or a combine plans nothing new
    if (!flow.isReady || hasPlan || isRunning) return;
    void flow.prepare("small").then(({ kind }) => {
      if (kind === "ready" || kind === "stale") return;
      // too few left: there is nothing to tell
      if (kind !== "too-few") showNotCombined();
      goHome();
    });
  }, [flow.isReady, hasPlan, isRunning, account?.address, networkId]);

  const isClosing = useRef(false);
  const combine = async () => {
    if (!plan || !networkId) return;
    isClosing.current = false;
    const outcome = await flow.combine();
    if (outcome.kind === "cancelled-early") {
      if (isClosing.current) return goHome();
      // Another account or network was picked meanwhile. The flow kept the plan
      // for the running combine: without it, the effect above plans for the new
      // one.
      if (
        plan.ownerAddress !== current.current.address ||
        networkId !== current.current.networkId
      ) {
        flow.reset();
      }
      return;
    }
    if (outcome.kind === "failed") {
      showNotCombined();
      return goHome();
    }
    const { combinedCount, resultCount, transactionIds } = outcome;
    const url = combineExplorerUrl(
      networkId,
      plan.ownerAddress,
      transactionIds,
    );
    const key = doneBannerKey(networkId, plan.ownerAddress);
    if (key) setDoneBanner(key, { combinedCount, resultCount });
    toast.custom(
      <UtxoToast
        variant="combined"
        combinedCount={combinedCount}
        resultCount={resultCount}
        onViewTx={() => void browser.tabs.create({ url })}
      />,
      { ...PILL, duration: 6_000 },
    );
    goHome();
  };

  if (!plan) {
    if (flow.isReady) return <Splash />;
    // Home offers the combine from its stored overview, also without a node:
    // planning starts once there is one, and until then there is a way out
    return (
      <>
        <PageHeader
          title="Combine UTXOs"
          showBack
          showClose
          onBack={() => navigate(-1)}
          onClose={goHome}
        />
        <Splash />
      </>
    );
  }
  if (flow.needsLedgerConnect && !isRunning) {
    return (
      <LedgerConnectForSign onBack={() => navigate(-1)} onClose={goHome} />
    );
  }

  const transactionCount = plan.transactions.length;
  return (
    <CombineReviewPage
      {...toCombineSummary(plan, {
        totalCount: flow.totalCount,
        walletAddress: plan.ownerAddress,
        fiatOf: format.fiatOf,
        currencyCode: format.currencyCode,
      })}
      selectedCount={plan.inputCount}
      resultCount={plan.resultCount}
      isSmallOnly
      ledger={
        flow.isLedger
          ? { transactionCount, approvalCount: transactionCount }
          : undefined
      }
      state={isRunning ? "loading" : "ready"}
      progress={progress && progress.total > 1 ? progress : undefined}
      // Back and Close stop a running combine; how it ends decides what shows
      onBack={() => (isRunning ? flow.cancel() : navigate(-1))}
      onClose={() => {
        if (!isRunning) return goHome();
        isClosing.current = true;
        flow.cancel();
      }}
      // a new tab closes the popup, and a running combine with it
      onRawDetails={
        isRunning
          ? undefined
          : () => void openUtxoPage({ select: "small", raw: true })
      }
      onCombine={combine}
    />
  );
}
