import { createRoot } from "react-dom/client";
import {
  createMemoryRouter,
  RouterProvider,
  useNavigate,
} from "react-router-dom";
import "@/entrypoints/main.css";
import PopupLayout from "@/components/layouts/PopupLayout";
import init from "@/wasm/core/kaspa";
import wasmUrl from "@/assets/kaspa_bg.wasm?url";
import UtxoPage from "@/components/screens/full-pages/UtxoPage";
import UtxoCombine from "@/components/screens/UtxoCombine";
import UtxoHomeBanner from "@/components/dashboard/UtxoHomeBanner";
import UtxoTab from "@/components/dashboard/UtxoTab";
import useKaspaHotWalletSigner from "@/hooks/wallet/useKaspaHotWalletSigner";
import { useUtxoOverview } from "@/hooks/utxo/useUtxoOverview";
import {
  accountAddresses,
  getState,
  type HarnessConfig,
  type HarnessState,
  initStore,
  update,
} from "./stubs";

declare global {
  interface Window {
    // set by the spec before the page loads
    __utxoConfig?: HarnessConfig;
    __utxo: {
      addresses: string[];
      state: () => HarnessState;
      update: typeof update;
      // the hot wallet signer of the latest render
      hotSigner: () => ReturnType<typeof useKaspaHotWalletSigner>;
    };
  }
}

// Home around its UTXO pieces, which are the real ones.
function Home() {
  const navigate = useNavigate();
  const overview = useUtxoOverview();
  return (
    <>
      <h1>Home</h1>
      <button onClick={() => navigate("/utxo-combine")}>Combine small</button>
      <UtxoHomeBanner overview={overview} onInfo={() => {}} />
      <UtxoTab overview={overview} />
    </>
  );
}

let hotSigner: ReturnType<typeof useKaspaHotWalletSigner>;
function HotSignerProbe() {
  hotSigner = useKaspaHotWalletSigner();
  return null;
}

(async () => {
  await init({ module_or_path: wasmUrl });
  const config = window.__utxoConfig ?? {};
  initStore(config);
  window.close = () => {
    getState().closed++;
  };
  (globalThis as { browser?: unknown }).browser = {
    runtime: { getManifest: () => ({ version: "0.0.0-harness" }) },
    tabs: {
      create: async ({ url }: { url: string }) => {
        getState().openedTabs.push(url);
      },
    },
  };
  window.__utxo = {
    addresses: accountAddresses(),
    state: getState,
    update,
    hotSigner: () => hotSigner,
  };

  // ?route=: where the page opens
  const route = new URLSearchParams(location.search).get("route") ?? "/utxo";
  const router = createMemoryRouter(
    [
      { path: "/utxo", element: <UtxoPage /> },
      {
        element: <PopupLayout />,
        children: [
          { path: "/dashboard", element: <Home /> },
          { path: "/utxo-combine", element: <UtxoCombine /> },
        ],
      },
    ],
    { initialEntries: [route] },
  );
  createRoot(document.getElementById("root")!).render(
    <>
      <HotSignerProbe />
      <RouterProvider router={router} />
    </>,
  );
})();
