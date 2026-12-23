import { build, type Plugin } from "esbuild";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

// The real lib/utxo modules and the real WASM, bundled with wxt/storage swapped
// for a Map (re-exported as `store`) and images as text. Its own module graph:
// wxt/storage keeps the `browser` it first saw, which another spec in the same
// worker may have stubbed.
export type UtxoModules = typeof import("@/lib/utxo/combine-history") &
  typeof import("@/lib/utxo/done-banner") &
  typeof import("@/lib/utxo/format") &
  typeof import("@/lib/utxo/in-flight") &
  typeof import("@/lib/utxo/open-page") &
  typeof import("@/lib/utxo/overview") &
  typeof import("@/lib/utxo/review") &
  typeof import("@/lib/utxo/rows") &
  Pick<typeof import("@/lib/consolidate"), "outpointKey" | "planCombine"> &
  Pick<
    typeof import("@/wasm/core/kaspa"),
    "PrivateKey" | "payToAddressScript"
  > & { store: Map<string, unknown> };

const repo = path.resolve(import.meta.dirname, "..");

const stubStorage: Plugin = {
  name: "stub-storage",
  setup(b) {
    b.onResolve({ filter: /^wxt\/storage$/ }, () => ({
      path: "storage",
      namespace: "stub",
    }));
    // every call waits a turn, like the real one: two unqueued
    // read-change-writes would lose one of them
    b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
      contents: `
        export const store = new Map();
        const turn = () => new Promise((r) => setTimeout(r, 1));
        const json = (v) => JSON.parse(JSON.stringify(v));
        export const storage = {
          getItem: async (k) => (await turn(), json(store.get(k) ?? null)),
          setItem: async (k, v) => (await turn(), void store.set(k, json(v))),
          removeItem: async (k) => void store.delete(k),
        };`,
    }));
  },
};

export async function loadUtxoModules(name: string): Promise<UtxoModules> {
  const outfile = path.join(tmpdir(), `${name}-${process.pid}.mjs`);
  await build({
    stdin: {
      contents: [
        ...[
          "combine-history",
          "done-banner",
          "format",
          "in-flight",
          "open-page",
          "overview",
          "review",
          "rows",
        ].map((file) => `export * from "@/lib/utxo/${file}";`),
        `export { outpointKey, planCombine } from "@/lib/consolidate";`,
        `export { default as init, PrivateKey, payToAddressScript } from "@/wasm/core/kaspa";`,
        `export { store } from "wxt/storage";`,
      ].join("\n"),
      resolveDir: repo,
      loader: "ts",
    },
    alias: { "@": repo },
    bundle: true,
    format: "esm",
    platform: "node",
    outfile,
    // react is CommonJS: its requires need one inside an ESM bundle
    banner: {
      js: `import { createRequire } from "node:module"; const require = createRequire(${JSON.stringify(import.meta.filename)});`,
    },
    loader: { ".svg": "text", ".png": "empty" },
    logLevel: "error",
    plugins: [stubStorage],
  });
  try {
    const { init, ...modules } = await import(pathToFileURL(outfile).href);
    await init({
      module_or_path: fs.readFileSync(path.join(repo, "assets/kaspa_bg.wasm")),
    });
    return modules;
  } finally {
    fs.rmSync(outfile, { force: true });
  }
}
