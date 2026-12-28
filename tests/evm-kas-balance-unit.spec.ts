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
    /** While set, a storage read waits for it, then reads what is stored by then. */
    storageRead?: Promise<void>;
    /** While set, a storage write rejects. */
    storageFull?: boolean;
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
/** Another extension page: its own modules, so its own mirror, over the same storage. */
let openPage: () => Promise<Bundle>;

const KASPLEX = "0x28c64"; // 167012
const IGRA = "0x97b4"; // 38836
const IGRA_MAINNET = "0x97b1"; // 38833
const HOSTS: Record<string, string> = {
  "rpc.igralabs.com:8545": IGRA_MAINNET,
  "rpc.kasplextest.xyz": KASPLEX,
  "galleon-testnet.igralabs.com:8545": IGRA,
};
const cacheKey = (address: string) => `testnet-10:${address}`;
const storageKey = (address: string, chainId: string) =>
  `local:cache:evmKasBalance:v2:${cacheKey(address)}:${chainId}`;

const repo = path.resolve(import.meta.dirname, "..");
const NS = "evm-kas-stub";
const AUTO_IMPORTS = "evm-kas-auto-imports";
const HARNESS = "evm-kas-harness";
const STUBS: [RegExp, string][] = [
  [
    new RegExp(`^${HARNESS}$`),
    `export const h = {}; export const store = (globalThis.__evmKasStore ??= new Map());`,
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
    `import { h, store } from "${HARNESS}";
     export const storage = {
       getItems: async (keys) => {
         if (h.storageRead) await h.storageRead;
         return keys.map((key) => ({ key, value: store.get(key) ?? null }));
       },
       setItem: async (k, v) => {
         if (h.storageFull) throw new Error("QuotaExceededError");
         store.set(k, v);
       },
       removeItems: async (keys) => keys.forEach((k) => store.delete(k)),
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
  const url = pathToFileURL(outfile).href;
  let pages = 0;
  openPage = () => import(`${url}?page=${++pages}`);
  b = await openPage();
});

/** What each chain's eth_getBalance does: a KAS amount, an error, or never answers. */
type Answer = string | "down" | "hangs";
let rpc: Record<string, Answer>;
let asked: string[];
let logged: string[];
let accounts = 0;
const nextAddress = () =>
  `0x${(++accounts).toString(16).padStart(40, "a")}` as const;

const realFetch = globalThis.fetch;
const realError = console.error;

test.beforeEach(() => {
  rpc = {};
  asked = [];
  logged = [];
  b.store.clear();
  b.h.settings = { networkId: "testnet-10", hideBalances: false };
  b.h.storageRead = undefined;
  b.h.storageFull = false;
  // The SWR cache and the balance mirror outlive a test: one address each.
  b.h.address = nextAddress();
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
  return {
    el,
    render: (next: React.ReactElement) =>
      b.React.act(async () => root.render(next)),
    unmount: () => b.React.act(async () => root.unmount()),
  };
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
  return {
    ...r,
    current: () => latest,
    rerender: () => r.render(b.React.createElement(Probe)),
  };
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
    switchTo: (address: `0x${string}`) => {
      b.h.address = address;
      return r.rerender();
    },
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

const seed = (entry: Record<string, string>, address = b.h.address!) => {
  for (const [chainId, balance] of Object.entries(entry))
    b.store.set(storageKey(address, chainId), balance);
};
const stored = () =>
  Object.fromEntries(
    [KASPLEX, IGRA]
      .map((chainId) => [
        chainId,
        b.store.get(storageKey(b.h.address!, chainId)),
      ])
      .filter(([, balance]) => balance !== undefined),
  );
/** What a page's cache returns for the current address, without the bigints. */
const cached = (page: Bundle) => {
  const entry = page.evmKasBalanceCache.read(cacheKey(b.h.address!));
  return (
    entry &&
    Object.fromEntries(Object.entries(entry).map(([k, v]) => [k, v.balance]))
  );
};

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
    const key = cacheKey(b.h.address!);
    const late = b.evmKasBalanceCache.load(key);
    await b.evmKasBalanceCache.write(key, IGRA, "3");
    await late;
    expect(cached(b)).toEqual({ [KASPLEX]: "1.5", [IGRA]: "3" });
    expect(stored()).toEqual({ [KASPLEX]: "1.5", [IGRA]: "3" });
  });

  test("(c) a load takes what another page stored, except over this page's own write", async () => {
    const key = cacheKey(b.h.address!);
    seed({ [KASPLEX]: "1.5", [IGRA]: "9.916" });
    await b.evmKasBalanceCache.load(key);
    expect(cached(b)).toEqual({ [KASPLEX]: "1.5", [IGRA]: "9.916" });

    let finishRead!: () => void;
    b.h.storageRead = new Promise((r) => (finishRead = r));
    const load = b.evmKasBalanceCache.load(key);
    const write = b.evmKasBalanceCache.write(key, KASPLEX, "2");
    // The other page: a newer Igra, and a Kasplex older than the write above.
    seed({ [KASPLEX]: "1.7", [IGRA]: "3" });
    finishRead();
    await Promise.all([load, write]);
    expect(cached(b)).toEqual({ [KASPLEX]: "2", [IGRA]: "3" });

    // A write before a load does not shield the chain from it.
    seed({ [KASPLEX]: "4" });
    await b.evmKasBalanceCache.load(key);
    expect(cached(b)).toEqual({ [KASPLEX]: "4", [IGRA]: "3" });
  });

  test("(c) a failed chain shows the balance another page read since", async () => {
    rpc = { [KASPLEX]: "2", [IGRA]: "9.916" };
    const r = await renderBalances();
    await until(() => Object.keys(r.balances() ?? {}).length === 2);
    await until(() => !r.current().isValidating);
    seed({ [IGRA]: "3" });
    rpc = { [KASPLEX]: "2.5", [IGRA]: "down" };
    await r.refetch();
    await until(() => r.balances()?.[KASPLEX]?.[0] === "2.5");
    await r.unmount();

    expect(r.balances()?.[IGRA]).toEqual(["3", "3000000000000000000"]);
    expect(stored()).toEqual({ [KASPLEX]: "2.5", [IGRA]: "3" });
  });

  test("(c) two pages writing different chains keep each other's", async () => {
    const key = cacheKey(b.h.address!);
    const other = await openPage();
    expect(other.evmKasBalanceCache).not.toBe(b.evmKasBalanceCache);
    // Both load before either has stored anything.
    await b.evmKasBalanceCache.load(key);
    await other.evmKasBalanceCache.load(key);

    await b.evmKasBalanceCache.write(key, KASPLEX, "2");
    await b.evmKasBalanceCache.write(key, IGRA, "9.916");
    await other.evmKasBalanceCache.write(key, IGRA, "3");
    expect(stored()).toEqual({ [KASPLEX]: "2", [IGRA]: "3" });

    for (const page of [b, other, await openPage()]) {
      await page.evmKasBalanceCache.load(key);
      expect(cached(page)).toEqual({ [KASPLEX]: "2", [IGRA]: "3" });
    }
  });

  test("(c) clear removes every chain of that address and no other", async () => {
    const key = cacheKey(b.h.address!);
    const neighbour = nextAddress();
    seed({ [KASPLEX]: "1", [IGRA]: "1" }, neighbour);
    await b.evmKasBalanceCache.write(key, KASPLEX, "2");
    await b.evmKasBalanceCache.write(key, IGRA, "3");
    await b.evmKasBalanceCache.clear(key);

    expect(cached(b)).toBeUndefined();
    expect([...b.store.keys()]).toEqual([
      storageKey(neighbour, KASPLEX),
      storageKey(neighbour, IGRA),
    ]);
  });

  test("(c) nothing is written when every chain fails", async () => {
    rpc = { [KASPLEX]: "down", [IGRA]: "down" };
    const r = await renderBalances();
    await until(() => logged.length === 2 && !r.current().isValidating);
    await r.unmount();
    expect(r.balances()).toEqual({});
    expect([...b.store.values()]).toEqual([]);
  });

  test("a cache write that fails is logged: the balances are still published", async () => {
    b.h.storageFull = true;
    rpc = { [KASPLEX]: "2", [IGRA]: "9.916" };
    const r = await renderBalances();
    await until(() => Object.keys(r.balances() ?? {}).length === 2);
    await until(() => !r.current().isValidating);
    await r.unmount();

    expect(r.balances()).toEqual({
      [KASPLEX]: ["2", "2000000000000000000"],
      [IGRA]: ["9.916", "9916000000000000000"],
    });
    expect(String(r.current().error)).toBe("undefined");
    // A rejection nobody handled would fail the test on its own.
    expect([...logged].sort()).toEqual(
      [KASPLEX, IGRA]
        .map(
          (id) =>
            `Error caching balance for chain ${id}: Error: QuotaExceededError`,
        )
        .sort(),
    );
    expect(b.store.size).toBe(0);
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

  test.describe("(e) the address changes", () => {
    const mountWithBalances = async () => {
      rpc = { [KASPLEX]: "2", [IGRA]: "9.916" };
      const r = await renderBalances();
      await until(() => Object.keys(r.balances() ?? {}).length === 2);
      await until(() => !r.current().isValidating);
      return r;
    };

    test("nothing cached: unknown until its own read, then absent if that fails", async () => {
      const r = await mountWithBalances();
      rpc = { [KASPLEX]: "hangs", [IGRA]: "hangs" };
      asked = [];
      await r.switchTo(nextAddress());
      expect(r.balances()).toBeUndefined();
      await until(() => asked.length === 2);
      expect(r.balances()).toBeUndefined();

      rpc = { [KASPLEX]: "down", [IGRA]: "down" };
      await r.switchTo(nextAddress());
      await until(() => logged.length === 2 && !r.current().isValidating);
      expect(r.balances()).toEqual({});
      await r.unmount();
    });

    test("its cached balances show while its read is pending", async () => {
      const r = await mountWithBalances();
      const next = nextAddress();
      seed({ [IGRA]: "3" }, next);
      rpc = { [KASPLEX]: "hangs", [IGRA]: "hangs" };
      await r.switchTo(next);
      await until(() => r.balances() !== undefined);
      expect(r.balances()).toEqual({ [IGRA]: ["3", "3000000000000000000"] });
      await r.unmount();
    });
  });
});

test.describe("useEvmKasBalanceByAddress (single chain)", () => {
  const renderOne = (chainId: `0x${string}` = IGRA) =>
    renderHook(() => b.useEvmKasBalanceByAddress(b.h.address, chainId));
  /** The extension opened again: nothing in memory, the same storage. */
  const reopen = async () => {
    const { settings, address } = b.h;
    b = await openPage();
    Object.assign(b.h, { settings, address });
  };

  test("returns the live balance, fresh, and stores it beside the other chain's", async () => {
    seed({ [KASPLEX]: "1.5" });
    rpc = { [IGRA]: "9.916" };
    const r = await renderOne();
    await until(() => r.current().data !== undefined);
    await r.unmount();
    expect(plain(r.current().data)).toEqual(["9.916", "9916000000000000000"]);
    expect(r.current().isFresh).toBe(true);
    expect(stored()).toEqual({ [KASPLEX]: "1.5", [IGRA]: "9.916" });
  });

  test("a later view whose read fails shows what the last one stored, not fresh", async () => {
    rpc = { [IGRA]: "9.916" };
    const first = await renderOne();
    await until(() => first.current().data !== undefined);
    await first.unmount();

    await reopen();
    rpc = { [IGRA]: "down" };
    const r = await renderOne();
    await until(() => r.current().error !== undefined);
    expect(plain(r.current().data)).toEqual(["9.916", "9916000000000000000"]);
    expect(r.current().isFresh).toBe(false);
    await r.unmount();
  });

  test("fresh follows the latest read: not after a failure, again after an answer", async () => {
    rpc = { [IGRA]: "9.916" };
    const r = await renderOne();
    const refetch = () =>
      b.React.act(async () => void (await r.current().mutate()));
    await until(() => r.current().isFresh);

    rpc = { [IGRA]: "down" };
    await refetch();
    await until(() => r.current().error !== undefined);
    expect(plain(r.current().data)).toEqual(["9.916", "9916000000000000000"]);
    expect(r.current().isFresh).toBe(false);

    rpc = { [IGRA]: "3" };
    await refetch();
    await until(() => r.current().isFresh);
    expect(plain(r.current().data)).toEqual(["3", "3000000000000000000"]);
    await r.unmount();
  });

  test("a cache write that fails is logged: the balance is still fresh", async () => {
    b.h.storageFull = true;
    rpc = { [IGRA]: "9.916" };
    const r = await renderOne();
    await until(() => r.current().isFresh);
    await r.unmount();
    expect(plain(r.current().data)).toEqual(["9.916", "9916000000000000000"]);
    expect(logged).toEqual([
      `Error caching balance for chain ${IGRA}: Error: QuotaExceededError`,
    ]);
  });

  test("a mainnet chain read on testnet stays out of the testnet balances", async () => {
    // INS reads Igra mainnet whichever network is selected.
    rpc = { [KASPLEX]: "2", [IGRA]: "3", [IGRA_MAINNET]: "9.916" };
    const one = await renderOne(IGRA_MAINNET);
    await until(() => one.current().isFresh);
    await one.unmount();
    expect(
      b.store.get(
        `local:cache:evmKasBalance:v2:mainnet:${b.h.address}:${IGRA_MAINNET}`,
      ),
    ).toBe("9.916");

    // Its consumers sum every chain they are given.
    const all = await renderBalances();
    await until(() => Object.keys(all.balances() ?? {}).length >= 2);
    await until(() => !all.current().isValidating);
    await all.unmount();
    expect(Object.keys(all.balances()!).sort()).toEqual([KASPLEX, IGRA].sort());
  });

  test.describe("the address changes while its RPC hangs", () => {
    const CACHED = ["3", "3000000000000000000"];

    test("the new address's cached balance shows once it has loaded", async () => {
      seed({ [IGRA]: "9.916" });
      rpc = { [IGRA]: "hangs" };
      const r = await renderOne();
      await until(() => r.current().data !== undefined);

      const next = nextAddress();
      seed({ [IGRA]: "3" }, next);
      b.h.address = next;
      await r.rerender();
      await until(() => r.current().data !== undefined);
      expect(plain(r.current().data)).toEqual(CACHED);
      expect(r.current().isFresh).toBe(false);
      await r.unmount();
    });

    test("the old address's load landing last does not hide it", async () => {
      seed({ [IGRA]: "9.916" });
      rpc = { [IGRA]: "hangs" };
      let finishRead!: () => void;
      b.h.storageRead = new Promise((r) => (finishRead = r));
      const r = await renderOne();

      const next = nextAddress();
      seed({ [IGRA]: "3" }, next);
      b.h.storageRead = undefined;
      b.h.address = next;
      await r.rerender();
      await until(() => r.current().data !== undefined);
      finishRead();
      await pause(50);
      expect(plain(r.current().data)).toEqual(CACHED);
      await r.unmount();
    });
  });

  test("another address's balance never stands in for this one's", async () => {
    rpc = { [IGRA]: "9.916" };
    const r = await renderOne();
    await until(() => r.current().data !== undefined);

    rpc = { [IGRA]: "hangs" };
    b.h.address = nextAddress();
    await r.rerender();
    expect(plain(r.current().data)).toBeUndefined();
    await r.unmount();
  });

  test("no address: unknown, and nothing is asked", async () => {
    b.h.address = undefined;
    const r = await renderOne();
    await pause(50);
    expect(plain(r.current().data)).toBeUndefined();
    expect(asked).toEqual([]);
    await r.unmount();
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
