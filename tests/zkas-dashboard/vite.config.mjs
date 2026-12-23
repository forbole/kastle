// Builds the real wallet dashboard (Kaspa and ZKas) with the background
// boundary, the wallet manager and every Kaspa data hook swapped for
// ./stubs.tsx. Modelled on tests/asset-detail.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import Unimport from "unimport/unplugin";
import { readFileSync } from "node:fs";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const repo = path.resolve(here, "../..");
const stubs = path.join(here, "stubs.tsx");
const guards = path.join(here, "router-guards.tsx");

// SwapRoute and BridgeRoute, verbatim from the popup router, over the stubs.
function routerGuards() {
  const src = readFileSync(
    path.join(repo, "entrypoints/popup/router.tsx"),
    "utf8",
  );
  const slice = (name) => {
    const start = src.indexOf(`const ${name} = `);
    const end = src.indexOf("\n};\n", start);
    if (start < 0 || end < 0)
      throw new Error(`zkas-dashboard harness: ${name} not found in router`);
    return src.slice(start, end + 4);
  };
  return `import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useFeatureFlags } from "@/hooks/useFeatureFlags";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import { SwapScreen as Swap, BridgeScreen as Bridge } from ${JSON.stringify(stubs)};
${slice("SwapRoute")}
${slice("BridgeRoute")}
export { SwapRoute, BridgeRoute };
`;
}

// Repo module (no extension) -> the stub export that stands in as its default.
// Every stub export is also re-exported by name.
const modules = {
  // The background boundary.
  "lib/zkas/popup-client": "getZKasPublicAccount",
  // Wallet, keyring, RPC and flags.
  "hooks/wallet/useWalletManager": "useWalletManager",
  "hooks/useKeyring": "useKeyring",
  "hooks/useBackupWarning": "useBackupWarning",
  // Resuming an interrupted ZKas setup (tests/zkas-network-consent).
  "hooks/useResumeZKasConnect": "useResumeZKasConnect",
  "hooks/useRpcClientStateful": "useRpcClientStateful",
  "hooks/useFeatureFlags": "useFeatureFlags",
  "hooks/useAnalytics": "useAnalytics",
  "components/side-menu/SideMenu": "SideMenu",
  "wasm/core/kaspa": "Empty",
  // Kaspa data hooks: each records the address it receives.
  "hooks/wallet/useKaspaBalance": "useKaspaBalance",
  "hooks/kasplex/useTokenListByAddress": "useTokenListByAddress",
  "hooks/kasplex/useTotalBalance": "useTotalBalance",
  "hooks/usePortfolioPerformance": "usePortfolioPerformance",
  "hooks/kasplex/useKrc20Prices": "useKrc20Prices",
  "hooks/kasplex/useKrc20Logo": "useKrc20Logo",
  "hooks/kasplex/useTokenInfo": "useTokenInfo",
  "lib/kcc20/useKcc20Tokens": "useKcc20Tokens",
  "lib/kcc20/useKcc20Price": "useKcc20Price",
  "hooks/krc721/useKRC721": "useKRC721ByAddress",
  "hooks/evm/useErc721AssetsFromApi": "useErc721AssetsFromApi",
  "hooks/kns/useKns": "useAssetsByAddress",
  "hooks/ins/useIns": "useInsDomainsByAddress",
  "hooks/dotk/useDotkNames": "useDotkNames",
  "hooks/evm/useErc20Assets": "useErc20Assets",
  "hooks/evm/useEvmKasBalance": "useEvmKasBalance",
  "hooks/useKaspaPrice": "useKaspaPrice",
  "hooks/useCurrencyValue": "useCurrencyValue",
};

export default defineConfig({
  root: here,
  logLevel: "warn",
  plugins: [
    {
      name: "zkas-dashboard-stubs",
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
          : id.split("?")[0] === guards
            ? routerGuards()
            : null,
    },
    Unimport.vite({
      presets: ["react"],
      // WXT auto-imports these; the dashboard relies on them.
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
