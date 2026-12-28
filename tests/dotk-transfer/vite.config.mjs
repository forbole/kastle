// Builds the real dotK transfer flow (DotkTransfer and its steps) with its
// wallet hooks and the Registrar swapped for ./stubs.ts. useFeatureFlags and
// the writes gate stay real, fed by a fake PostHog.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import Unimport from "unimport/unplugin";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const repo = path.resolve(here, "../..");
const stubs = path.join(here, "stubs.ts");

// Module path -> the stub export that stands in for it (as default and by name).
const hooks = {
  "hooks/wallet/useWalletManager": "useWalletManager",
  "hooks/wallet/useKaspaHotWalletSigner": "useKaspaHotWalletSigner",
  "hooks/useRpcClientStateful": "useRpcClientStateful",
  "hooks/useRecentAddresses": "useRecentAddresses",
  "hooks/useKaspaPrice": "useKaspaPrice",
  "hooks/useCurrencyValue": "useCurrencyValue",
  "hooks/useAnalytics": "useAnalytics",
};
// Modules whose named exports all come from the stubs.
const whole = [
  "contexts/PostHogWrapperProvider",
  "hooks/names/useResolveRecipient",
  "lib/dotk/registrar",
  "lib/service/extension-service",
  "components/screens/Settings",
  "wasm/core/kaspa",
];
const ext = "(\\.tsx?)?$";

export default defineConfig({
  root: here,
  logLevel: "warn",
  plugins: [
    {
      name: "dotk-transfer-stubs",
      resolveId: (id) => (id.startsWith("stub:") ? `\0${id}` : null),
      load: (id) =>
        id.startsWith("\0stub:")
          ? `export { ${id.slice(6)} as default, ${id.slice(6)} } from ${JSON.stringify(stubs)};`
          : null,
    },
    Unimport.vite({
      presets: ["react"],
      // WXT auto-imports it; the success and failure screens rely on that.
      imports: [{ name: "useRpcClientStateful", from: stubs }],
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
      { find: /^@sentry\/react$/, replacement: stubs },
      { find: /^wxt\/storage$/, replacement: stubs },
      { find: /^wxt\/browser$/, replacement: stubs },
      { find: /^@\/(.*)$/, replacement: `${repo}/$1` },
    ],
  },
  build: {
    emptyOutDir: true,
    minify: false,
    rollupOptions: {
      shimMissingExports: true,
      onwarn: (warning, warn) => {
        if (warning.code !== "SHIMMED_EXPORT") warn(warning);
      },
    },
  },
});
