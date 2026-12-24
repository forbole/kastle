import { test, expect } from "@playwright/test";
import { build, type Plugin } from "esbuild";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Window } from "happy-dom";
import { parseEther } from "viem";

// The real EvmKasAsset row over the real useEvmKasBalance hooks, balance cache,
// SWR and viem, rendered under happy-dom. The two testnet RPCs are answered by
// `rpc` below. Stubbed: settings, the wallet's EVM address, the router, browser
// storage (a Map) and the WXT auto-imports the row uses for price and currency.
type Stubs = {
  h: {
    address?: `0x${string}`;
    settings: {
      networkId: string;
      hideBalances: boolean;
      isLegacyEvmAddressEnabled?: boolean;
    };
  };
  store: Map<string, unknown>;
};
type Bundle = typeof import("@/hooks/evm/useEvmKasBalance") &
  Stubs & {
    useEvmKasBalanceByAddress: typeof import("@/hooks/evm/useEvmKasBalanceByAddress").default;
    EvmKasAsset: typeof import("@/components/dashboard/EvmKasAsset").default;
    evmKasBalanceCache: typeof import("@/lib/cache/evmKasBalanceCache").evmKasBalanceCache;
    React: typeof import("react");
    createRoot: typeof import("react-dom/client").createRoot;
  };

let b: Bundle;

const KASPLEX = "0x28c64"; // 167012
const IGRA = "0x97b4"; // 38836
const HOSTS: Record<string, string> = {
  "rpc.kasplextest.xyz": KASPLEX,
  "galleon-testnet.igralabs.com:8545": IGRA,
};
const cacheKey = (address: string) =>
  `local:cache:evmKasBalance:v2:testnet-10:${address}`;

const repo = path.resolve(import.meta.dirname, "..");
const NS = "evm-kas-stub";
const AUTO_IMPORTS = "evm-kas-auto-imports";
const HARNESS = "evm-kas-harness";
const STUBS: [RegExp, string][] = [
  [
    new RegExp(`^${HARNESS}$`),
    `export const h = {}; export const store = new Map();`,
  ],
  [
    new RegExp(`^${AUTO_IMPORTS}$`),
    `export const useKaspaPrice = () => ({ kaspaPrice: 0.02 });
     export const useCurrencyValue = (n) => ({ amount: n, code: "USD" });`,
  ],
  [
    /\/useSettings$/,
    `import { h } from "${HARNESS}"; export const useSettings = () => [h.settings];`,
  ],
  [
    /\/useEvmAddress$/,
    `import { h } from "${HARNESS}"; export default () => h.address;`,
  ],
  [/^react-router-dom$/, `export const useNavigate = () => () => {};`],
  [
    /^wxt\/storage$/,
    `import { store } from "${HARNESS}";
     export const storage = {
       getItem: async (k) => store.get(k) ?? null,
       setItem: async (k, v) => void store.set(k, v),
       removeItem: async (k) => void store.delete(k),
     };`,
  ],
];
const stubs: Plugin = {
  name: NS,
  setup(p) {
    p.onResolve({ filter: /.*/ }, (args) => {
      const hit = STUBS.find(([re]) => re.test(args.path));
      return hit
        ? {
            path: args.path.split("/").at(-1)!,
            namespace: NS,
            pluginData: hit[1],
          }
        : undefined;
    });
    p.onLoad({ filter: /.*/, namespace: NS }, (args) => ({
      contents: args.pluginData,
      loader: "js",
      resolveDir: repo,
    }));
  },
};

test.beforeAll(async () => {
  // SWR and react-dom decide "server or browser" once, at import.
  const win = new Window();
  Object.assign(globalThis, {
    window: win,
    document: win.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const outfile = path.join(tmpdir(), `evm-kas-balance-${process.pid}.mjs`);
  await build({
    stdin: {
      contents: [
        `export * from "@/hooks/evm/useEvmKasBalance";`,
        `export { default as useEvmKasBalanceByAddress } from "@/hooks/evm/useEvmKasBalanceByAddress";`,
        `export { default as EvmKasAsset } from "@/components/dashboard/EvmKasAsset";`,
        `export { evmKasBalanceCache } from "@/lib/cache/evmKasBalanceCache";`,
        `export * as React from "react";`,
        `export { createRoot } from "react-dom/client";`,
        `export { h, store } from "${HARNESS}";`,
      ].join("\n"),
      resolveDir: repo,
      loader: "ts",
    },
    bundle: true,
    platform: "node",
    format: "esm",
    outfile,
    tsconfig: path.join(repo, "tsconfig.json"),
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"development"' },
    loader: { ".svg": "empty", ".png": "empty" },
    inject: [AUTO_IMPORTS],
    plugins: [stubs],
    // viem's websocket client is CommonJS and requires node builtins.
    banner: {
      js: `import { createRequire as __cr } from "node:module"; const require = __cr(${JSON.stringify(import.meta.url)});`,
    },
    logLevel: "error",
  });
  b = (await import(pathToFileURL(outfile).href)) as Bundle;
});

/** What each chain's eth_getBalance does: a KAS amount, an error, or never answers. */
type Answer = string | "down" | "hangs";
let rpc: Record<string, Answer>;
let asked: string[];
let logged: string[];
let accounts = 0;

const realFetch = globalThis.fetch;
const realError = console.error;

test.beforeEach(() => {
  rpc = {};
  asked = [];
  logged = [];
  b.store.clear();
  b.h.settings = { networkId: "testnet-10", hideBalances: false };
  // The SWR cache and the balance mirror outlive a test: one address each.
  b.h.address = `0x${(++accounts).toString(16).padStart(40, "a")}`;
  console.error = (...args) => void logged.push(args.map(String).join(" "));
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const chainId = HOSTS[new URL(url).host];
    const { id, method } = JSON.parse(String(init.body));
    if (!chainId || method !== "eth_getBalance")
      throw new Error(`unmocked ${method} at ${url}`);
    asked.push(chainId);
    const answer = rpc[chainId];
    // Deaf to the abort signal too: a fetch that never settles at all.
    if (answer === "hangs") return new Promise(() => {});
    if (answer === "down") throw new TypeError("Failed to fetch");
    return Response.json({
      jsonrpc: "2.0",
      id,
      result: `0x${parseEther(answer).toString(16)}`,
    });
  }) as typeof fetch;
});
test.afterEach(async () => {
  globalThis.fetch = realFetch;
  console.error = realError;
});

const pause = (ms: number) =>
  b.React.act(() => new Promise((r) => setTimeout(r, ms)));

/** Polls (inside act) until `ok`, for at most 2 s: far below viem's 10 s timeout. */
async function until(ok: () => boolean) {
  for (let i = 0; i < 100 && !ok(); i++) await pause(20);
  expect(ok()).toBe(true);
}

async function mount(element: React.ReactElement) {
  const el = document.createElement("div");
  const root = b.createRoot(el);
  await b.React.act(async () => root.render(element));
  return { el, unmount: () => b.React.act(async () => root.unmount()) };
}

type Balance = { rawBalance: bigint; balance: string };
// Strings, not bigints: a failed bigint assertion kills the Playwright worker.
const plain = (d?: Balance) => d && [d.balance, String(d.rawBalance)];

async function renderHook<T>(useHook: () => T) {
  let latest!: T;
  const Probe = () => {
    latest = useHook();
    return null;
  };
  const r = await mount(b.React.createElement(Probe));
  return { ...r, current: () => latest };
}

const renderBalances = async () => {
  const r = await renderHook(() => b.useEvmKasBalancesByAddress(b.h.address));
  return {
    ...r,
    balances: () => {
      const { data } = r.current();
      return (
        data &&
        Object.fromEntries(Object.entries(data).map(([k, v]) => [k, plain(v)]))
      );
    },
    refetch: () => b.React.act(async () => void (await r.current().mutate())),
  };
};
const renderRow = async () => {
  const r = await mount(
    b.React.createElement(b.EvmKasAsset, { chainId: IGRA }),
  );
  return {
    ...r,
    texts: () => [...r.el.querySelectorAll("span")].map((s) => s.textContent),
  };
};

const seed = (entry: Record<string, string>) =>
  b.store.set(cacheKey(b.h.address!), entry);
const stored = () => b.store.get(cacheKey(b.h.address!));

test.describe("useEvmKasBalances", () => {
  test("(a) one chain fails, one answers: the failed chain is absent, not 0", async () => {
    rpc = { [KASPLEX]: "down", [IGRA]: "9.916" };
    const r = await renderBalances();
    await until(() => !r.current().isValidating);
    await r.unmount();

    expect(r.balances()).toEqual({ [IGRA]: ["9.916", "9916000000000000000"] });
    expect(logged).toHaveLength(1);
    expect(logged[0]).toContain(`Error fetching balance for chain ${KASPLEX}:`);
    // One request per chain: no viem retries, the refresh interval is the retry.
    expect([...asked].sort()).toEqual([KASPLEX, IGRA].sort());
  });

  test("(a) a chain that never answers does not hold back the other", async () => {
    rpc = { [KASPLEX]: "hangs", [IGRA]: "9.916" };
    const r = await renderBalances();
    await until(() => r.balances()?.[IGRA] !== undefined);

    expect(r.balances()).toEqual({ [IGRA]: ["9.916", "9916000000000000000"] });
    // Kasplex is still pending: igra did not wait for it to time out.
    expect(r.current().isValidating).toBe(true);
    expect(stored()).toEqual({ [IGRA]: "9.916" });
    await r.unmount();
  });

  test("(b) a failed chain keeps its last known balance, rawBalance included", async () => {
    seed({ [KASPLEX]: "1.5", [IGRA]: "9.916" });
    rpc = { [KASPLEX]: "2", [IGRA]: "down" };
    const r = await renderBalances();
    await until(() => r.balances()?.[KASPLEX]?.[0] === "2");
    await until(() => !r.current().isValidating);
    await r.unmount();

    expect(r.balances()).toEqual({
      [KASPLEX]: ["2", "2000000000000000000"],
      [IGRA]: ["9.916", "9916000000000000000"],
    });
  });

  test("(b) every chain fails after a good read: both balances stay", async () => {
    rpc = { [KASPLEX]: "2", [IGRA]: "9.916" };
    const r = await renderBalances();
    await until(() => Object.keys(r.balances() ?? {}).length === 2);
    await until(() => !r.current().isValidating);
    rpc = { [KASPLEX]: "down", [IGRA]: "down" };
    asked = [];
    await r.refetch();
    await until(() => asked.length === 2 && !r.current().isValidating);
    await r.unmount();

    expect(r.balances()).toEqual({
      [KASPLEX]: ["2", "2000000000000000000"],
      [IGRA]: ["9.916", "9916000000000000000"],
    });
    expect(stored()).toEqual({ [KASPLEX]: "2", [IGRA]: "9.916" });
  });

  test("(c) the cache write keeps the failed chain's value and updates the other", async () => {
    seed({ [KASPLEX]: "1.5", [IGRA]: "9.916" });
    rpc = { [KASPLEX]: "2", [IGRA]: "down" };
    const r = await renderBalances();
    await until(() => logged.length === 1 && !r.current().isValidating);
    await r.unmount();
    expect(stored()).toEqual({ [KASPLEX]: "2", [IGRA]: "9.916" });
  });

  test("(c) a cache load that lands after a write does not undo it", async () => {
    // Every screen that shows a balance loads the entry as it mounts.
    seed({ [KASPLEX]: "1.5", [IGRA]: "9.916" });
    const key = `testnet-10:${b.h.address}`;
    const late = b.evmKasBalanceCache.load(key);
    await b.evmKasBalanceCache.write(key, IGRA, "3");
    await late;
    await b.evmKasBalanceCache.write(key, KASPLEX, "2");
    expect(stored()).toEqual({ [KASPLEX]: "2", [IGRA]: "3" });
  });

  test("(c) nothing is written when every chain fails", async () => {
    rpc = { [KASPLEX]: "down", [IGRA]: "down" };
    const r = await renderBalances();
    await until(() => logged.length === 2 && !r.current().isValidating);
    await r.unmount();
    expect(r.balances()).toEqual({});
    expect([...b.store.values()]).toEqual([]);
  });

  test("(c) a real 0 is a balance: returned and cached over the old value", async () => {
    seed({ [IGRA]: "9.916" });
    rpc = { [KASPLEX]: "down", [IGRA]: "0" };
    const r = await renderBalances();
    await until(() => r.balances()?.[IGRA]?.[0] === "0");
    await r.unmount();
    expect(r.balances()).toEqual({ [IGRA]: ["0", "0"] });
    expect(stored()).toEqual({ [IGRA]: "0" });
  });

  test("a 0 an older version cached for a failed read is not trusted", async () => {
    b.store.set(`local:cache:evmKasBalance:testnet-10:${b.h.address}`, {
      [KASPLEX]: "0",
      [IGRA]: "0",
    });
    rpc = { [KASPLEX]: "down", [IGRA]: "down" };
    const r = await renderBalances();
    await until(() => logged.length === 2 && !r.current().isValidating);
    await r.unmount();
    expect(r.balances()).toEqual({});
  });
});

test.describe("useEvmKasBalanceByAddress (single chain)", () => {
  const renderOne = () =>
    renderHook(() => b.useEvmKasBalanceByAddress(b.h.address!, IGRA));

  test("returns the live balance and never writes the shared cache", async () => {
    rpc = { [IGRA]: "9.916" };
    const r = await renderOne();
    await until(() => r.current().data !== undefined);
    await r.unmount();
    expect(plain(r.current().data)).toEqual(["9.916", "9916000000000000000"]);
    expect(b.store.size).toBe(0);
  });

  test("shows the cached balance, rawBalance included, while the RPC hangs", async () => {
    seed({ [IGRA]: "9.916" });
    rpc = { [IGRA]: "hangs" };
    const r = await renderOne();
    await until(() => r.current().data !== undefined);
    await r.unmount();
    expect(plain(r.current().data)).toEqual(["9.916", "9916000000000000000"]);
  });
});

test.describe("EvmKasAsset row", () => {
  const PRICE = "$0.02";

  test("(d) unknown balance: — for the amount and the fiat value", async () => {
    rpc = { [KASPLEX]: "1", [IGRA]: "down" };
    const r = await renderRow();
    // Not read yet, then failed.
    expect(r.texts()).toEqual(["iKAS", "—", PRICE, "—"]);
    await until(() => logged.length === 1);
    await pause(50);
    expect(r.texts()).toEqual(["iKAS", "—", PRICE, "—"]);
    await r.unmount();
  });

  test("(d) a real zero: 0 and $0.00", async () => {
    rpc = { [KASPLEX]: "down", [IGRA]: "0" };
    const r = await renderRow();
    await until(() => r.texts()[1] !== "—");
    expect(r.texts()).toEqual(["iKAS", "0", PRICE, "≈ $0.00"]);
    await r.unmount();
  });

  test("(d) a real balance: the amount and its fiat value", async () => {
    rpc = { [KASPLEX]: "hangs", [IGRA]: "9.916" };
    const r = await renderRow();
    await until(() => r.texts()[1] === "9.916");
    expect(r.texts()).toEqual(["iKAS", "9.916", PRICE, "≈ $0.20"]);
    await r.unmount();
  });

  test("(d) hidden balances win over unknown", async () => {
    b.h.settings.hideBalances = true;
    rpc = { [KASPLEX]: "down", [IGRA]: "down" };
    const r = await renderRow();
    await until(() => logged.length === 2);
    expect(r.texts()).toEqual(["iKAS", "*****", PRICE, "≈ $*****"]);
    await r.unmount();
  });

  test("the row names the legacy EVM address only while the setting is on", async () => {
    b.h.settings.isLegacyEvmAddressEnabled = true;
    rpc = { [KASPLEX]: "0", [IGRA]: "0" };
    const r = await renderRow();
    await until(() => r.texts().includes("0"));
    expect(r.texts()).toEqual([
      "iKAS",
      "Legacy EVM address",
      "0",
      PRICE,
      "≈ $0.00",
    ]);
    await r.unmount();
  });
});
