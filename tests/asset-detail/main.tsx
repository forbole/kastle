import React from "react";
import ReactDOM from "react-dom/client";
import {
  createMemoryRouter,
  Outlet,
  RouterProvider,
  useLocation,
} from "react-router-dom";
import "@/entrypoints/main.css";
import "preline/preline";
import useResetPreline from "@/hooks/useResetPreline";
import "@hackernoon/pixel-icon-library/fonts/iconfont.css";
import KasAsset from "@/components/screens/KasAsset";
import TokenAsset from "@/components/screens/KRC20Asset";
import Erc20Asset from "@/components/screens/Erc20Asset";
import EvmKasAsset from "@/components/screens/EvmKasAsset";
import DotkAsset from "@/components/screens/DotkAsset";
import Kcc20Asset, { Kcc20AssetPending } from "@/components/screens/Kcc20Asset";
import Assets from "@/components/dashboard/Assets";
import Dashboard from "@/components/screens/Dashboard";
import ManageAssets from "@/components/screens/ManageAssets";
import AssetSelect from "@/components/screens/asset-selector/AssetSelect";
import Settings from "@/components/screens/Settings";
import UtxoModeIntro from "@/components/screens/UtxoModeIntro";
import TokenDetailPage, {
  TokenDetailTab,
} from "@/ui/popup/kcc20/TokenDetailPage";
import type { HistoryRecord, HistoryStatus } from "@/lib/history/types";
import { HistoryDetail } from "@/ui/popup/history/HistoryDetail";
import { HistoryList } from "@/ui/popup/history/HistoryList";
import { historyDetailExtras } from "@/ui/popup/history/detailExtras";

const TXID = "0123456789abcdef".repeat(4);

// Token info as mobile lists it; the tabs switch for real.
function TokenInfoHarness() {
  const [tab, setTab] = React.useState<TokenDetailTab>("assetInfo");
  return (
    <TokenDetailPage
      name="WHALE"
      tokenName="Whale Token"
      balance="128,001 WHALE"
      network="kcc20"
      networkName="Kaspa"
      tokenId="ca8a8ed8…94c04"
      decimal="0"
      activeTab={tab}
      onTabChange={setTab}
      history={<p>history body</p>}
      onSend={() => {}}
    />
  );
}

// The activity sheet as the wired screens render it (historyDetailExtras);
// status=<HistoryStatus> stands in for a feed that answers it.
function ActivityHarness() {
  const [open, setOpen] = React.useState(true);
  const status = (params.get("status") ?? "unknown") as HistoryStatus;
  const record: HistoryRecord = {
    id: "r1",
    family: "kcc20",
    txid: TXID,
    kind: "send",
    direction: "out",
    amount: {
      value: { raw: "5", decimals: 0, symbol: "WHALE" },
      quality: "exact",
    },
    kasLeg: { value: null, quality: "unavailable" },
    fiat: { value: null, quality: "unavailable" },
    time: { value: Date.UTC(2026, 9, 1, 12), quality: "approximate" },
    counterparty: {
      value: { address: "kaspa:qf34f0243", label: "f34f0243...e9cad" },
      quality: "exact",
    },
    fee: { value: null, quality: "unavailable" },
    status,
    explorer: { url: `https://kascov.io/#/mainnet/tx/${TXID}` },
  };
  return open ? (
    <div id="popup">
      <button type="button">opener</button>
      <HistoryDetail
        record={record}
        onClose={() => setOpen(false)}
        {...historyDetailExtras(record)}
      />
    </div>
  ) : (
    <span data-testid="closed">closed</span>
  );
}

// Every route the screens leave for renders its own path, so the spec can read it.
function Landed() {
  const { pathname, search } = useLocation();
  return <span data-testid="landed">{pathname + search}</span>;
}

// As PopupLayout: Preline autoInit on mount and on every route change.
function PrelineShell() {
  const { pathname } = useLocation();
  useResetPreline([pathname]);
  return <Outlet />;
}

// The shell alone over a hand-driven source whose pages never add rows.
// window.__requests counts onLoadMore; __start/__finish move one load through
// its edges; __rerender re-renders the parent, handing a fresh onLoadMore.
// inflight=1: a source reporting hasMore false while a page is still loading.
function PagingHarness() {
  const w = window as unknown as Record<string, unknown> & {
    __requests: number;
  };
  const inflight = params.has("inflight");
  const [loading, setLoading] = React.useState(inflight);
  const [, setTick] = React.useState(0);
  React.useEffect(() => {
    w.__requests = 0;
    w.__rerender = () => setTick((t) => t + 1);
    w.__start = () => setLoading(true);
    w.__finish = () => setLoading(false);
  }, []);
  return (
    <HistoryList
      records={[]}
      isLoading={false}
      isLoadingMore={loading}
      error={null}
      hasMore={!inflight}
      onLoadMore={() => {
        w.__requests++;
      }}
      onRetry={() => {}}
    />
  );
}

const params = new URLSearchParams(location.search);
const router = createMemoryRouter(
  [
    {
      element: <PrelineShell />,
      children: [
        { path: "/kas-asset", element: <KasAsset /> },
        { path: "/token-asset/:ticker", element: <TokenAsset /> },
        { path: "/erc20-asset/:chainId/:address", element: <Erc20Asset /> },
        { path: "/evm-asset/:chainId", element: <EvmKasAsset /> },
        { path: "/dotk/:name", element: <DotkAsset /> },
        {
          path: "/kcc20/:covenantId",
          // kcc20Pending=1: what the route guard shows while it waits.
          element: params.has("kcc20Pending") ? (
            <Kcc20AssetPending />
          ) : (
            <Kcc20Asset />
          ),
        },
        // As Storybook renders it: no history slot, so History falls back to the
        // explorer link.
        {
          path: "/token-detail-no-history",
          element: (
            <TokenDetailPage
              name="KTEST"
              network="kcc20"
              networkName="Kaspa"
              tokenId="abab…abab"
              activeTab="history"
              onTabChange={() => {}}
              onOpenExplorer={() => {}}
            />
          ),
        },
        { path: "/token-detail-info", element: <TokenInfoHarness /> },
        { path: "/kcc20-activity", element: <ActivityHarness /> },
        { path: "/history-paging", element: <PagingHarness /> },
        {
          path: "/dashboard-assets",
          element: (
            <div className="p-4">
              <Assets />
            </div>
          ),
        },
        // The real Dashboard (tab row + Manage Assets menu) and the page it opens.
        { path: "/dashboard-home", element: <Dashboard /> },
        { path: "/manage-assets", element: <ManageAssets /> },
        { path: "/asset-select", element: <AssetSelect /> },
        { path: "/settings", element: <Settings /> },
        { path: "/utxo-mode-intro", element: <UtxoModeIntro /> },
        { path: "*", element: <Landed /> },
      ],
    },
  ],
  { initialEntries: [params.get("route") ?? "/kas-asset"] },
);

ReactDOM.createRoot(document.getElementById("root")!).render(
  // As PopupLayout; h=<px> shortens it to check Send never covers content.
  <div
    id="popup"
    className="w-[375px] overflow-hidden bg-icy-blue-950 font-sans text-white"
    style={{ height: Number(params.get("h") ?? 600) }}
  >
    <RouterProvider router={router} />
  </div>,
);
