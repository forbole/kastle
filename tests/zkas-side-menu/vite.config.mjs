// Builds the real wallet switcher (SideMenu and the classic wallet and account
// items) with the background boundary, the wallet and account managers and
// the Kaspa balance hooks swapped for ./stubs.tsx. Modelled on
// tests/zkas-dashboard.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import Unimport from "unimport/unplugin";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const repo = path.resolve(here, "../..");
const stubs = path.join(here, "stubs.tsx");

// Repo module (no extension) -> the stub export that stands in as its default.
// Every stub export is also re-exported by name.
const modules = {
  // The background boundary.
  "lib/zkas/popup-client": "getZKasSwitchAccounts",
  // Wallet, accounts, keyring and RPC.
  "hooks/wallet/useWalletManager": "useWalletManager",
  "hooks/wallet/useAccountManager": "useAccountManager",
  "hooks/wallet/useWalletEditor": "useWalletEditor",
  "hooks/useKeyring": "useKeyring",
  "hooks/useRpcClientStateful": "useRpcClientStateful",
  "hooks/useAnalytics": "useAnalytics",
  "wasm/core/kaspa": "Empty",
  // Kaspa balance hooks: each records the address it receives.
  "hooks/kasplex/useTotalBalanceByAccount": "useTotalBalanceByAccount",
  "hooks/wallet/useKaspaBalance": "useKaspaBalance",
  "hooks/useKaspaPrice": "useKaspaPrice",
  "hooks/useCurrencyValue": "useCurrencyValue",
};

export default defineConfig({
  root: here,
  logLevel: "warn",
  plugins: [
    {
      name: "zkas-side-menu-stubs",
      enforce: "pre",
      async resolveId(id, importer, options) {
        if (id.startsWith("stub:")) return `\0${id}`;
        if (!importer || importer.startsWith("\0")) return null;
        const resolved = await this.resolve(id, importer, {
          ...options,
          skipSelf: true,
        });
        if (!resolved) return null;
        const rel = path
          .relative(repo, resolved.id.split("?")[0])
          .replace(/\.(tsx?|jsx?)$/, "");
        return modules[rel] ? `\0stub:${modules[rel]}` : null;
      },
      load: (id) =>
        id.startsWith("\0stub:")
          ? `export { ${id.slice(6)} as default } from ${JSON.stringify(stubs)};
export * from ${JSON.stringify(stubs)};`
          : null,
    },
    Unimport.vite({
      presets: ["react"],
      // WXT auto-imports these; the side menu relies on them.
      imports: [
        { name: "useSettings", from: "@/hooks/useSettings" },
        {
          name: "default",
          as: "useCurrencyValue",
          from: "@/hooks/useCurrencyValue",
        },
        {
          name: "default",
          as: "useRpcClientStateful",
          from: "@/hooks/useRpcClientStateful",
        },
        {
          name: "default",
          as: "useKaspaPrice",
          from: "@/hooks/useKaspaPrice",
        },
        { name: "storage", from: "wxt/storage" },
        { name: "browser", from: "wxt/browser" },
      ],
    }),
    react(),
  ],
  resolve: {
    alias: [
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
