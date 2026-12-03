import { test, expect } from "@playwright/test";
import { build } from "esbuild";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Window } from "happy-dom";
import type { BuiltTx, FundingUtxo, SubmitState } from "@kassealhq/sdk";
import type { KassealToken, KassealTxStatus } from "@/lib/kasseal/api";
import type { KassealPreview } from "@/lib/kasseal/prepared";
import type { KassealSwapInput } from "@/hooks/swap/useKassealSwap";
import type { L1SwapHandlers } from "@/hooks/swap/l1Types";

// "Check Activity" leaves Swap: its /tx watcher goes with it. The real
// useKassealSwap, useKcc20SwapHistory and the root layout's
// useKassealSettleWatch, bundled together as one popup context, so Swap and
// Activity share the pending and activity stores. Stubbed: the context hooks,
// the WASM signer and owner key, the toast (JSX), the stored-feed cache and
// the network (kascov lists nothing yet; Kasseal's /tx answers `kind`).
type Bundle = typeof import("@/hooks/swap/useKassealSwap") &
  typeof import("@/hooks/useKcc20SwapHistory") &
  typeof import("@/hooks/useKassealSettleWatch") & {
    pending: typeof import("@/lib/kasseal/pending");
    activity: typeof import("@/lib/kasseal/activity");
    React: typeof import("react");
    createRoot: typeof import("react-dom/client").createRoot;
    SWRConfig: typeof import("swr").SWRConfig;
    useSWR: typeof import("swr").default;
  };

let b: Bundle;

const WALLET = "kaspa:qtrader";
const COV = "ab".repeat(32);

// "hook": only the Activity hook's own import is stubbed.
const STUBS: [RegExp, string, string?][] = [
  [
    /^@\/hooks\/useSettings(\.ts)?$/,
    `export const useSettings = () => [{ networkId: "mainnet" }];`,
  ],
  [
    /^@\/hooks\/useFeatureFlags(\.ts)?$/,
    `export const useFeatureFlags = () => ({ isKcc20StandardEnabled: true });`,
  ],
  [
    /^@\/lib\/kcc20\/useKcc20Tokens(\.ts)?$/,
    `export default () => ({ data: [], isLoading: false });`,
  ],
  [
    /^@\/lib\/braid\/pending$/,
    `export const getPendingBraidSwaps = async () => []; export const subscribeBraidSwaps = () => () => {};`,
    "hook",
  ],
  [
    /^@\/lib\/kcc20\/swap$/,
    `export const fetchKronMarkets = async () => Object.assign([], { graduated: [] });`,
    "hook",
  ],
  [
    /^@\/lib\/kcc20\/history$/,
    `export const standardOwnerKey = () => new Uint8Array(32).fill(5);
     export const ownerStrings = () => ["${"05".repeat(32)}", "presence:${"05".repeat(32)}", "p2pkh:00"];`,
    "hook",
  ],
  [
    /^@\/lib\/activity\/feed-store$/,
    `export const storeActivity = () => {}; export const useStoredActivity = () => undefined;`,
  ],
  [
    /^@\/components\/Toast$/,
    `const push = (kind) => (m) => (globalThis.__toasts ??= []).push([kind, m]);
     export default { success: push("success"), error: push("error"), info: push("info") };`,
  ],
  [
    /^@\/lib\/kasseal\/sign$/,
    `export const signKassealTx = async (wallet, built) => { await wallet.signTx({}, []); return built.txJson + ":signed"; };`,
  ],
];

test.beforeAll(async () => {
  // SWR and react-dom decide "server or browser" once, at import.
  const win = new Window();
  Object.assign(globalThis, {
    window: win,
    document: win.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const repo = path.resolve(import.meta.dirname, "..");
  const outfile = path.join(
    tmpdir(),
    `kasseal-activity-reconcile-${process.pid}.mjs`,
  );
  await build({
    stdin: {
      contents: [
        `export * from "@/hooks/swap/useKassealSwap";`,
        `export * from "@/hooks/useKcc20SwapHistory";`,
        `export * from "@/hooks/useKassealSettleWatch";`,
        `export * as pending from "@/lib/kasseal/pending";`,
        `export * as activity from "@/lib/kasseal/activity";`,
        `export * as React from "react";`,
        `export { createRoot } from "react-dom/client";`,
        `export { SWRConfig, default as useSWR } from "swr";`,
      ].join("\n"),
      resolveDir: repo,
      loader: "ts",
    },
    bundle: true,
    platform: "node",
    format: "esm",
    outfile,
    tsconfig: path.join(repo, "tsconfig.json"),
    define: { "process.env.NODE_ENV": '"development"' },
    loader: {
      ".png": "empty",
      ".svg": "empty",
      ".jpg": "empty",
      ".webp": "empty",
      ".css": "empty",
    },
    plugins: [
      {
        name: "hook-stubs",
        setup(p) {
          p.onResolve({ filter: /^@\// }, (args) => {
            const hit = STUBS.find(
              ([re, , only]) =>
                re.test(args.path) &&
                (!only || args.importer.endsWith("useKcc20SwapHistory.ts")),
            );
            return hit
              ? { path: args.path, namespace: "stub", pluginData: hit[1] }
              : undefined;
          });
          p.onLoad({ filter: /.*/, namespace: "stub" }, (args) => ({
            contents: args.pluginData,
            loader: "js",
          }));
        },
      },
    ],
    logLevel: "silent",
  });
  b = (await import(pathToFileURL(outfile).href)) as Bundle;
});

/** browser.storage.local in memory, through JSON like the real store. */
let store: Record<string, unknown> = {};
/** What Kasseal's /tx answers for every txid, to Swap and the root watch alike. */
let kind: KassealTxStatus["kind"] = "unknown";
let txReads = 0;
const realBrowser = Object.getOwnPropertyDescriptor(globalThis, "browser");
const realFetch = globalThis.fetch;
test.afterAll(() => {
  if (realBrowser) Object.defineProperty(globalThis, "browser", realBrowser);
  else delete (globalThis as { browser?: unknown }).browser;
});
test.beforeEach(() => {
  store = {};
  kind = "unknown";
  txReads = 0;
  (globalThis as { __toasts?: unknown[] }).__toasts = [];
  (globalThis as any).browser = {
    storage: {
      local: {
        async get(key: string | null) {
          if (key === null) return structuredClone(store);
          return key in store ? { [key]: structuredClone(store[key]) } : {};
        },
        async set(items: Record<string, unknown>) {
          for (const [k, v] of Object.entries(items))
            store[k] = JSON.parse(JSON.stringify(v));
        },
        async remove(key: string) {
          delete store[key];
        },
      },
    },
  };
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = decodeURIComponent(String(input));
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), { status: 200 });
    const tx = url.match(/kasseal\.com\/v1\/tx\/(.+)$/);
    if (tx) {
      txReads++;
      if (kind === "unknown") return new Response("", { status: 404 });
      return json(
        kind === "accepted" ? { kind, acceptingBlueScore: 9 } : { kind },
      );
    }
    if (url.includes("kascov.io") && url.includes("/addr/"))
      return json({
        token_holdings: [],
        tip_daa: 603303261,
        tip_at_ms: 1795750893029,
      });
    if (url.includes("kascov.io") && url.includes("/transfers"))
      return json({ transfers: [] });
    return new Response("", { status: 404 });
  }) as typeof fetch;
});
test.afterEach(() => {
  globalThis.fetch = realFetch;
});

const TOKEN: KassealToken = {
  covenantId: COV,
  name: "Seal",
  ticker: "SEAL",
  decimals: 8,
  totalSupply: 10n ** 17n,
  holders: 3,
  phase: "bonding",
  verification: "verified",
  curve: {
    lotsSold: 10,
    curveLots: 1000,
    lotSize: 1_000_000_000n,
    nextLotPrice: 50_000_000n,
    raisedSompi: 0n,
    targetSompi: 0n,
  },
};
const BUY: KassealPreview = {
  side: "buy",
  amountIn: "1000000000", // 10 KAS
  walletDebitSompi: "1030000000",
  minOut: "18000000000",
  expectedOut: "20000000000", // 200 SEAL
  feeSompi: "2000000",
  tradingFeeSompi: "10000000",
};
const built = {
  txid: "tx1",
  txJson: "{}",
  consumes: [{ txid: "f1", index: 0 }],
  inputsToSign: [],
  budgets: [],
  produces: [],
  feeSompi: 2_000n,
  feerate: 1n,
} as unknown as BuiltTx;

const tick = () =>
  b.React.act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
const until = async (cond: () => boolean, ms = 3_000) => {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error("condition never held");
    await tick();
  }
};

/** Swap: one buy confirmed, posted, its outcome unknown; then Swap unmounts. */
async function confirmThenLeaveSwap() {
  const { React, createRoot, SWRConfig } = b;
  let t = 0;
  const input: KassealSwapInput = {
    side: "buy",
    token: TOKEN,
    amountUnits: 1_000_000_000n,
    address: WALLET,
    network: "mainnet",
    wallet: { kasSompi: 5_000_000_000n },
    slippage: 0.5,
    quoteClient: async () => BUY,
    trade: {
      makeBuilder: () => ({
        builder: {} as never,
        lastFunding: () =>
          [{ outpoint: { txid: "f1", index: 0 } }] as unknown as FundingUtxo[],
      }),
      build: async () => built,
      post: async (x) =>
        ({ kind: "submitted", txid: x.txid, at: 0 }) as SubmitState,
      status: b.pending.kassealTxStatusOf("mainnet")!,
      now: () => (t += 1_000),
      sleepUntil: async (until) => {
        t = Math.max(t, until);
      },
      pollMs: 0,
    },
    signer: {
      signInputDigest: async () => "",
      signTx: async (tx: never) => tx,
    } as unknown as KassealSwapInput["signer"],
    settlePollMs: 5,
  };
  let swap: L1SwapHandlers | undefined;
  const Swap = () => {
    swap = b.useKassealSwap(input);
    return null;
  };
  const root = createRoot(document.createElement("div"));
  await React.act(async () =>
    root.render(
      React.createElement(
        SWRConfig,
        { value: { provider: () => new Map(), dedupingInterval: 0 } },
        React.createElement(Swap),
      ),
    ),
  );
  await tick();
  await React.act(() => swap!.onConfirm());
  expect(swap!.pending).toBe(true);
  expect(swap!.extraErrorMessage).toBe(b.pending.KASSEAL_PENDING_COPY);
  const report = swap!.report;
  // "Check Activity": Swap and its /tx watcher go.
  await React.act(async () => root.unmount());
  return { input, report };
}

/** Activity, under the root layout's settle watch (polling every 5 ms here). */
async function openActivity(onBalances?: () => void) {
  const { React, createRoot, SWRConfig } = b;
  let latest: ReturnType<typeof b.useKcc20SwapHistory> | undefined;
  const Activity = () => {
    b.useKassealSettleWatch(5);
    latest = b.useKcc20SwapHistory(WALLET, true);
    // The token balances, under useKcc20Tokens' key.
    b.useSWR(
      onBalances ? ["kcc20Tokens", "mainnet", WALLET, true] : null,
      async () => {
        onBalances?.();
        return [];
      },
    );
    return null;
  };
  const root = createRoot(document.createElement("div"));
  await React.act(async () =>
    root.render(
      React.createElement(
        SWRConfig,
        { value: { provider: () => new Map() } },
        React.createElement(Activity),
      ),
    ),
  );
  const row = () =>
    latest?.family?.swaps.find((s) => s.id.startsWith("kasseal:"));
  return { row, unmount: () => React.act(async () => root.unmount()) };
}

const marker = () =>
  b.pending.kassealTradeKey("mainnet", WALLET, COV) in store
    ? (store[b.pending.kassealTradeKey("mainnet", WALLET, COV)] as {
        startedAt?: number;
        unseenSince?: number;
      })
    : undefined;

/** The trade went unseen past the unseen bound: since its start and its last POST. */
const unseenPastBound = () => {
  const t = Date.now() - b.pending.KASSEAL_UNSEEN_GIVE_UP_MS - 1;
  marker()!.startedAt = t;
  marker()!.unseenSince = t;
};

test("Swap unmounted: Activity's root watch reads /tx and the dropped trade stops showing Pending", async () => {
  await confirmThenLeaveSwap();
  const activity = await openActivity();
  await until(() => activity.row()?.status === "pending");
  // Still unseen: followed, not released.
  const before = txReads;
  await until(() => txReads >= before + 3);
  expect(activity.row()?.status).toBe("pending");
  expect(marker()).toBeDefined();

  kind = "dropped";
  await until(() => activity.row()?.status === "failed");
  expect(marker()).toBeUndefined();
  expect((await b.activity.getKassealActivity())[0].state).toBe("not-sent");
  // Nothing open: the watch stops asking.
  const after = txReads;
  await tick();
  await tick();
  expect(txReads).toBe(after);
  await activity.unmount();
});

test("Swap unmounted: a trade that lands shows Completed on Activity", async () => {
  await confirmThenLeaveSwap();
  const activity = await openActivity();
  await until(() => activity.row()?.status === "pending");
  kind = "accepted";
  await until(() => activity.row()?.status === "completed");
  expect(activity.row()).toMatchObject({
    fromAmount: "10",
    toAmount: "200",
    txHash: "tx1",
  });
  expect(marker()).toBeUndefined();
  await activity.unmount();
});

test("Swap unmounted: the 10 minute unseen bound ends the trade as not sent on Activity", async () => {
  await confirmThenLeaveSwap();
  // /tx answers but has never seen it, for longer than the unseen bound.
  unseenPastBound();
  const activity = await openActivity();
  await until(() => activity.row()?.status === "failed");
  expect(marker()).toBeUndefined();
  expect((await b.activity.getKassealActivity())[0].state).toBe("not-sent");
  await activity.unmount();
});

test("Swap unmounted: the 30 minute hold bound releases a trade still in the mempool", async () => {
  await confirmThenLeaveSwap();
  kind = "submitted";
  const activity = await openActivity();
  await until(() => activity.row()?.status === "pending");
  marker()!.startedAt = Date.now() - b.pending.KASSEAL_HOLD_MAX_MS - 1;
  await until(() => activity.row()?.status === "failed");
  expect(marker()).toBeUndefined();
  expect((await b.activity.getKassealActivity())[0].state).toBe("expired");
  await activity.unmount();
});

// QA's mainnet sell: the confirm gave up "busy" (the SDK's deadline passed
// with no acceptance seen) after its POST went out, then the popup closed.
// Each test opens the popup again on the root layout's settle watch alone and
// follows the trade to its one definite end, the marker (the pair's lock) and
// the Activity row agreeing at every step.
test.describe("busy after a POST, then the popup reopens", () => {
  /** Lock and row agree: held with Pending, or free with a terminal row. */
  const agree = (row: { status?: string } | undefined) =>
    expect(marker() !== undefined).toBe(row?.status === "pending");

  /** Swap mounted again over the pair; `builds` counts what a confirm built. */
  async function mountSwap(input: KassealSwapInput) {
    const { React, createRoot, SWRConfig } = b;
    let builds = 0;
    const again: KassealSwapInput = {
      ...input,
      trade: {
        ...input.trade,
        build: async () => {
          builds++;
          return built;
        },
      },
    };
    let swap: L1SwapHandlers | undefined;
    const Swap = () => {
      swap = b.useKassealSwap(again);
      return null;
    };
    const root = createRoot(document.createElement("div"));
    await React.act(async () =>
      root.render(
        React.createElement(
          SWRConfig,
          { value: { provider: () => new Map(), dedupingInterval: 0 } },
          React.createElement(Swap),
        ),
      ),
    );
    await tick();
    return {
      h: () => swap!,
      builds: () => builds,
      unmount: () => React.act(async () => root.unmount()),
    };
  }

  test("confirmed: the row lands, the pair frees and the token balances refetch", async () => {
    const { report } = await confirmThenLeaveSwap();
    expect(report).toMatchObject({
      flow: "kasseal-swap",
      posted: "tx1",
      cleared: false,
    });
    expect(JSON.stringify(report)).toContain("busy");
    let balanceReads = 0;
    const activity = await openActivity(() => balanceReads++);
    await until(() => activity.row()?.status === "pending");
    agree(activity.row());
    // Still in the mempool: held.
    kind = "submitted";
    const before = txReads;
    await until(() => txReads >= before + 3);
    expect(activity.row()?.status).toBe("pending");
    agree(activity.row());
    const shown = balanceReads;
    kind = "confirmed";
    await until(() => activity.row()?.status === "completed");
    expect(activity.row()).toMatchObject({ txHash: "tx1", toAmount: "200" });
    await until(() => marker() === undefined);
    agree(activity.row());
    await until(() => balanceReads > shown);
    await activity.unmount();
  });

  test("never seen by /tx: held inside the unseen bound, then not sent with the pair freed", async () => {
    await confirmThenLeaveSwap();
    const activity = await openActivity();
    await until(() => activity.row()?.status === "pending");
    agree(activity.row());
    unseenPastBound();
    await until(() => activity.row()?.status === "failed");
    expect((await b.activity.getKassealActivity())[0].state).toBe("not-sent");
    expect(marker()).toBeUndefined();
    agree(activity.row());
    await activity.unmount();
  });

  test("dropped: not sent at once, the pair freed with a terminal row", async () => {
    await confirmThenLeaveSwap();
    kind = "dropped";
    const activity = await openActivity();
    await until(() => activity.row()?.status === "failed");
    expect((await b.activity.getKassealActivity())[0].state).toBe("not-sent");
    expect(marker()).toBeUndefined();
    agree(activity.row());
    await activity.unmount();
  });

  test("may still land, with the marker lost as the popup closed: the pair is blocked again and a second confirm builds nothing", async () => {
    const { input } = await confirmThenLeaveSwap();
    // The popup died between clearing the marker and settling the row.
    delete store[b.pending.kassealTradeKey("mainnet", WALLET, COV)];
    kind = "submitted";
    const activity = await openActivity();
    await until(() => marker() !== undefined);
    expect(activity.row()?.status).toBe("pending");
    agree(activity.row());
    // Swap over the same pair: held, and a press spends nothing.
    const swap = await mountSwap(input);
    await until(() => swap.h().pending);
    await b.React.act(() => swap.h().onConfirm());
    expect(swap.builds()).toBe(0);
    expect(swap.h().extraErrorMessage).toBe(b.pending.KASSEAL_PENDING_COPY);
    await swap.unmount();
    kind = "confirmed";
    await until(() => activity.row()?.status === "completed");
    await until(() => marker() === undefined);
    agree(activity.row());
    await activity.unmount();
  });
});
