import { createRoot } from "react-dom/client";
import { Toaster } from "react-hot-toast";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import "@/entrypoints/main.css";
import init from "@/wasm/core/kaspa";
import wasmUrl from "@/assets/kaspa_bg.wasm?url";
import UtxoPage from "@/components/screens/full-pages/UtxoPage";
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
    };
  }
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
  window.__utxo = { addresses: accountAddresses(), state: getState, update };

  const router = createMemoryRouter(
    [{ path: "/utxo", element: <UtxoPage /> }],
    { initialEntries: [config.route ?? "/utxo"] },
  );
  createRoot(document.getElementById("root")!).render(
    <>
      <RouterProvider router={router} />
      <Toaster position="top-center" />
    </>,
  );
})();
