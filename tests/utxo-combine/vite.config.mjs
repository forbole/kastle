// Builds the real UTXO screens (real hooks/utxo, lib/utxo, lib/consolidate and
// signer hooks, real WASM) with the wallet, node, background signer, Ledger and
// settings swapped for ./stubs.tsx.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import Unimport from "unimport/unplugin";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const repo = path.resolve(here, "../..");
const stubs = path.join(here, "stubs.tsx");

// Module path -> the stub export that stands in for it (as default and by name).
const modules = {
  "hooks/useRpcClientStateful": "useRpcClientStateful",
  "hooks/wallet/useWalletManager": "useWalletManager",
  "hooks/wallet/useKaspaBackgroundSigner": "useKaspaBackgroundSigner",
  "hooks/useLedgerTransport": "useLedgerTransport",
  "lib/wallet/account-factory": "AccountFactory",
  "hooks/useExtensionUtils": "useExtensionUtils",
  "hooks/useSettings": "useSettings",
  "hooks/useKaspaPrice": "useKaspaPrice",
  "hooks/useCurrencyValue": "useCurrencyValue",
  "lib/utxo/open-page": "openUtxoPage",
  "components/screens/ledger-connect/LedgerConnectForSign":
    "LedgerConnectForSign",
  // only its explorer link maps are read
  "components/screens/Settings": "explorerTxLinks",
};

// The real module, recorded: only the spy itself gets the original.
const spies = {
  "lib/consolidate": path.join(here, "consolidate-spy.ts"),
  "lib/wallet/resolve-derivation": path.join(here, "resolve-derivation-spy.ts"),
};

export default defineConfig({
  root: here,
  logLevel: "warn",
  plugins: [
    {
      name: "utxo-combine-stubs",
      enforce: "pre",
      // by resolved file, so relative imports are caught too
      async resolveId(id, importer, options) {
        if (id.startsWith("stub:")) return `\0${id}`;
        if (!importer || importer.startsWith("\0")) return null;
        const resolved = await this.resolve(id, importer, {
          ...options,
          skipSelf: true,
        });
        if (!resolved) return null;
        const file = path
          .relative(repo, resolved.id.split("?")[0])
          .replace(/\.(tsx?|jsx?)$/, "");
        if (modules[file]) return `\0stub:${modules[file]}`;
        const spy = spies[file];
        return spy && importer !== spy ? spy : null;
      },
      load: (id) =>
        id.startsWith("\0stub:")
          ? `export * from ${JSON.stringify(stubs)}; export { ${id.slice(6)} as default } from ${JSON.stringify(stubs)};`
          : null,
    },
    Unimport.vite({ presets: ["react"] }),
    react(),
  ],
  resolve: {
    alias: [
      { find: /^wxt\/storage$/, replacement: stubs },
      { find: /^@\/(.*)$/, replacement: `${repo}/$1` },
    ],
  },
  build: { emptyOutDir: true, minify: false, target: "esnext" },
});
