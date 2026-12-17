// Builds the real ZKAS send screen on the shared token send screens, with the
// hooks and WASM stubbed as in ../kcc20-send and the ZKas popup client swapped
// for ./stubs.ts. ZKAS_SEND_HARNESS_REPO points the `@/` alias at another
// checkout.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import Unimport from "unimport/unplugin";
import path from "node:path";
import process from "node:process";

const here = path.dirname(new URL(import.meta.url).pathname);
const repo = process.env.ZKAS_SEND_HARNESS_REPO ?? path.resolve(here, "../..");
const stubs = path.join(here, "stubs.ts");

// Module path -> the stub export that stands in for it (as default and by name).
const hooks = {
  "hooks/wallet/useWalletManager": "useWalletManager",
  "hooks/wallet/useKaspaHotWalletSigner": "useKaspaHotWalletSigner",
  "hooks/wallet/useKaspaBalance": "useKaspaBalance",
  "hooks/useRpcClientStateful": "useRpcClientStateful",
  "hooks/useRecentAddresses": "useRecentAddresses",
  "hooks/useKaspaPrice": "useKaspaPrice",
  "hooks/useCurrencyValue": "useCurrencyValue",
  "hooks/useMempoolStatus": "useMempoolStatus",
  "hooks/usePriorityFeeEstimate": "usePriorityFeeEstimate",
  "hooks/useAnalytics": "useAnalytics",
  "hooks/kasplex/useKrc20Logo": "useKrc20Logo",
  "lib/kcc20/useKcc20Tokens": "useKcc20Tokens",
  "lib/kcc20/useKcc20History": "useKcc20History",
  "hooks/evm/useErc20Assets": "useErc20Assets",
  "hooks/evm/useEvmKasBalance": "useEvmKasBalance",
  "hooks/evm/useErc20Balance": "useErc20Balance",
};
// Modules whose named exports all come from the stubs.
const whole = [
  "hooks/useSettings",
  "hooks/useKasFeeEstimate",
  "hooks/useFeatureFlags",
  "hooks/names/useResolveRecipient",
  "hooks/kasplex/useTokenInfo",
  "hooks/kasplex/useKrc20Prices",
  "hooks/kasplex/useTokenBalance",
  "hooks/kasplex/useTokenListByAddress",
  "hooks/evm/useZealousSwapMetadata",
  "hooks/kns/useKns",
  "lib/kcc20",
  "lib/kcc20/useKcc20Price",
  "lib/kcc20/transfer",
  "lib/kcc20/standard/build-transfer",
  "lib/service/extension-service",
  "components/screens/Settings",
  "wasm/core/kaspa",
  "lib/zkas/popup-client",
  "lib/zkas/client",
];
const ext = "(\\.tsx?)?$";

export default defineConfig({
  root: here,
  logLevel: "warn",
  plugins: [
    {
      name: "zkas-send-stubs",
      resolveId: (id) => (id.startsWith("stub:") ? `\0${id}` : null),
      load: (id) =>
        id.startsWith("\0stub:")
          ? `export { ${id.slice(6)} as default, ${id.slice(6)} } from ${JSON.stringify(stubs)};`
          : null,
    },
    Unimport.vite({
      presets: ["react"],
      imports: ["useRpcClientStateful", "useSettings", "useAnalytics"].map(
        (name) => ({ name, from: stubs }),
      ),
    }),
    react(),
  ],
  resolve: {
    alias: [
      ...Object.entries(hooks).map(([from, name]) => ({
        find: new RegExp(`^@/${from}${ext}`),
        replacement: `stub:${name}`,
      })),
      ...whole.map((from) => ({
        find: new RegExp(`^@/${from}${ext}`),
        replacement: stubs,
      })),
      // DetailsStep pulls the currency flags by absolute path.
      {
        find: /^\/node_modules\/(.*)$/,
        replacement: `${repo}/node_modules/$1`,
      },
      { find: /^@sentry\/react$/, replacement: stubs },
      { find: /^wxt\/storage$/, replacement: stubs },
      { find: /^wxt\/browser$/, replacement: stubs },
      { find: /^@\/(.*)$/, replacement: `${repo}/$1` },
    ],
  },
  build: {
    emptyOutDir: true,
    minify: false,
    // lib/krc20 and lib/kaspa import more of the WASM than the screens call.
    rollupOptions: {
      shimMissingExports: true,
      onwarn: (warning, warn) => {
        if (warning.code !== "SHIMMED_EXPORT") warn(warning);
      },
    },
  },
});
