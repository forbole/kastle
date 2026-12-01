import { test, expect } from "@playwright/test";
import { build } from "esbuild";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Window } from "happy-dom";

// KaspaRocket's catalogue in the Swap picker: the real
// hooks/swap/kasparocketListing.ts and lib/kasparocket/client.ts, bundled
// with lib/kasparocket/config stubbed (as the feature-flag spec does) so the
// gate can be flipped, and fetch stubbed so nothing leaves. The hook is
// rendered under happy-dom with its own SWR cache.
type Bundle = typeof import("@/hooks/swap/kasparocketListing") &
  typeof import("@/components/screens/asset-selector/SwapFamilyTabs") & {
    makeKaspaRocket: typeof import("@/lib/kasparocket/client").makeKaspaRocket;
    React: typeof import("react");
    createRoot: typeof import("react-dom/client").createRoot;
    SWRConfig: typeof import("swr").SWRConfig;
  };

let b: Bundle;
const gate = globalThis as unknown as { __rocketConfigured: boolean };

const CONFIG_STUB = `
  export const ROCKET_PROXY_URL = "https://proxy.test";
  export const ROCKET_PROXY_TOKEN = "t";
  export const rocketConfigured = () => globalThis.__rocketConfigured === true;
  export const KASPAROCKET_PROVIDER = { id: "kasparocket", name: "KaspaRocket" };
`;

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
    `kasparocket-catalogue-${process.pid}.mjs`,
  );
  await build({
    stdin: {
      contents: [
        `export * from "@/hooks/swap/kasparocketListing";`,
        `export { inFamily, hasFamilyRow } from "@/components/screens/asset-selector/SwapFamilyTabs";`,
        `export { makeKaspaRocket } from "@/lib/kasparocket/client";`,
        `export * as React from "react";`,
        `export { createRoot } from "react-dom/client";`,
        `export { SWRConfig } from "swr";`,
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
    loader: { ".png": "empty", ".svg": "empty" },
    plugins: [
      {
        name: "config-stub",
        setup(p) {
          // `@/lib/kasparocket/config` from the hook, `./config` from client.ts.
          p.onResolve({ filter: /kasparocket\/config$|^\.\/config$/ }, (a) =>
            a.path.includes("kasparocket/config") ||
            a.importer.includes(path.join("lib", "kasparocket"))
              ? { path: "config", namespace: "stub" }
              : undefined,
          );
          p.onResolve({ filter: /^@\/contexts\/SettingsContext$/ }, () => ({
            path: "settings",
            namespace: "stub",
          }));
          p.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({
            contents:
              a.path === "config"
                ? CONFIG_STUB
                : `export const NetworkType = { Mainnet: "mainnet", TestnetT10: "testnet-10" };`,
            loader: "js",
          }));
        },
      },
    ],
    logLevel: "silent",
  });
  b = (await import(pathToFileURL(outfile).href)) as Bundle;
});

// ── fetch stub ────────────────────────────────────────────────────────────

type Handler = (url: string) => Promise<Response>;
const realFetch = globalThis.fetch;
const realNow = Date.now;
let calls: string[] = [];
let probesOpen = 0;
let probesPeak = 0;
const rejections: unknown[] = [];
const onRejection = (e: unknown) => rejections.push(e);

const json = (body: unknown) =>
  Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
  );
const token = (id: string) => ({
  token_id: id,
  ticker: id.toUpperCase(),
  token_name: `Token ${id}`,
  image_url: `https://img.test/${id}.png`,
});
const pooled = (id: string) => [
  { utxo_type: "token", lp_amm_covenant_id: "" },
  { utxo_type: "amm", lp_amm_covenant_id: `lp-${id}` },
];

/**
 * Serves `/api/tokens` from `catalogue` and each by-token probe from
 * `probe`, counting every request and the probes open at once.
 */
function serve(
  catalogue: () => Promise<Response>,
  probe: (id: string) => Promise<Response>,
) {
  const handler: Handler = async (url) => {
    const u = new URL(url);
    if (u.pathname === "/api/tokens") return catalogue();
    const m = /^\/api\/covenants\/by-token\/(.+)$/.exec(u.pathname);
    if (!m) return new Response("", { status: 404 });
    probesPeak = Math.max(probesPeak, ++probesOpen);
    try {
      // Held open a tick so concurrent probes overlap.
      await new Promise((r) => setTimeout(r, 5));
      return await probe(decodeURIComponent(m[1]));
    } finally {
      probesOpen--;
    }
  };
  globalThis.fetch = ((input: RequestInfo | URL) => {
    calls.push(String(input));
    return handler(String(input));
  }) as typeof fetch;
}

// The SDK retries a network failure itself, at most twice (maxRetries 2).
const SDK_ATTEMPTS = 3;
const probedIds = () =>
  Array.from(
    new Set(
      calls.flatMap((u) => {
        const m = /\/api\/covenants\/by-token\/(.+)$/.exec(u);
        return m ? [decodeURIComponent(m[1])] : [];
      }),
    ),
  ).sort();
const catalogueCalls = () =>
  calls.filter((u) => new URL(u).pathname === "/api/tokens").length;
const probeCalls = () =>
  calls.filter((u) => u.includes("/api/covenants/by-token/")).length;

test.beforeEach(() => {
  b.clearKaspaRocketPools();
  gate.__rocketConfigured = true;
  calls = [];
  probesOpen = 0;
  probesPeak = 0;
  rejections.length = 0;
  process.on("unhandledRejection", onRejection);
});
test.afterEach(() => {
  process.off("unhandledRejection", onRejection);
  globalThis.fetch = realFetch;
  Date.now = realNow;
});

const kr = () => b.makeKaspaRocket();

/** Renders useKaspaRocketCatalogue; `latest()` is its last answer. */
async function render(networkId: string | undefined, enabled: boolean) {
  const { React, createRoot, SWRConfig } = b;
  let latest: ReturnType<typeof b.useKaspaRocketCatalogue>;
  const Probe = () => {
    latest = b.useKaspaRocketCatalogue(networkId, enabled);
    return null;
  };
  const root = createRoot(document.createElement("div"));
  await React.act(async () =>
    root.render(
      React.createElement(
        SWRConfig,
        { value: { provider: () => new Map(), dedupingInterval: 0 } },
        React.createElement(Probe),
      ),
    ),
  );
  return {
    latest: () => latest,
    /** Lets SWR's fetch and the probes settle. */
    settle: async () => {
      for (let i = 0; i < 20; i++) {
        await React.act(() => new Promise((r) => setTimeout(r, 10)));
      }
    },
    unmount: () => React.act(async () => root.unmount()),
  };
}

// ── specs ─────────────────────────────────────────────────────────────────

test("lists only the catalogue tokens that report a pool", async () => {
  serve(
    () =>
      json([
        token("a"),
        token("b"),
        token("c"),
        token("d"),
        // Unlistable: no id, no ticker. Never probed.
        { token_id: "", ticker: "X" },
        { token_id: "e" },
      ]),
    (id) =>
      id === "a" || id === "d"
        ? json(pooled(id))
        : id === "c"
          ? Promise.reject(new TypeError("offline"))
          : json([]),
  );
  const listed = await b.probeKaspaRocketCatalogue(kr());
  expect(listed).toEqual([
    {
      tokenId: "a",
      ticker: "A",
      image: "https://img.test/a.png",
      decimals: 3,
    },
    {
      tokenId: "d",
      ticker: "D",
      image: "https://img.test/d.png",
      decimals: 3,
    },
  ]);
  // b has no pool, c's probe failed (after the SDK's own bounded retries):
  // neither is listed. e and "" are never asked.
  expect(probedIds()).toEqual(["a", "b", "c", "d"]);
  expect(probeCalls()).toBeLessThanOrEqual(3 + 1 + SDK_ATTEMPTS);
  expect(rejections).toEqual([]);
});

test("probes in batches of KASPAROCKET_PROBES_IN_FLIGHT, one catalogue page only", async () => {
  expect(b.KASPAROCKET_PROBES_IN_FLIGHT).toBe(5);
  expect(b.KASPAROCKET_CATALOGUE_LIMIT).toBeGreaterThan(
    b.KASPAROCKET_PROBES_IN_FLIGHT,
  );
  const all = Array.from({ length: 200 }, (_, i) => token(`t${i}`));
  serve(
    () => json(all),
    (id) => json(pooled(id)),
  );
  const listed = await b.probeKaspaRocketCatalogue(kr());
  expect(probesPeak).toBe(b.KASPAROCKET_PROBES_IN_FLIGHT);
  // A page of the catalogue, not every token: probed and listed alike.
  expect(probeCalls()).toBe(b.KASPAROCKET_CATALOGUE_LIMIT);
  expect(listed).toHaveLength(b.KASPAROCKET_CATALOGUE_LIMIT);
  expect(listed!.map((t) => t.tokenId)).toEqual(
    all.slice(0, b.KASPAROCKET_CATALOGUE_LIMIT).map((t) => t.token_id),
  );
});

test("the in-flight cap is shared: two batches with disjoint ids never exceed it together", async () => {
  const cat = Array.from({ length: 12 }, (_, i) => token(`c${i}`));
  const held = Array.from({ length: 12 }, (_, i) => `h${i}`);
  serve(
    () => json(cat),
    (id) => json(pooled(id)),
  );
  // The catalogue's probe, the holdings listing and a one-token probe (the
  // path useKaspaRocketPool takes) at once, their ids disjoint.
  const [listed, routable, one] = await Promise.all([
    b.probeKaspaRocketCatalogue(kr()),
    b.probeKaspaRocketListing(kr(), held, held[0]),
    b.probeKaspaRocketListing(kr(), ["solo"], "solo"),
  ]);
  expect(probesPeak).toBeLessThanOrEqual(b.KASPAROCKET_PROBES_IN_FLIGHT);
  // Bounded, not serialised: the shared slots were all in use at once.
  expect(probesPeak).toBe(b.KASPAROCKET_PROBES_IN_FLIGHT);
  expect(listed).toHaveLength(cat.length);
  expect(routable.size).toBe(held.length);
  expect(one.get("solo")).toBe("lp-solo");
  // Every id asked once; none twice.
  expect(probeCalls()).toBe(cat.length + held.length + 1);
  // Two disjoint plain batches, as two listing hooks mounted together.
  b.clearKaspaRocketPools();
  calls = [];
  probesPeak = 0;
  await Promise.all([
    b.probeKaspaRocketListing(
      kr(),
      Array.from({ length: 10 }, (_, i) => `x${i}`),
      undefined,
    ),
    b.probeKaspaRocketListing(
      kr(),
      Array.from({ length: 10 }, (_, i) => `y${i}`),
      undefined,
    ),
  ]);
  expect(probesPeak).toBeLessThanOrEqual(b.KASPAROCKET_PROBES_IN_FLIGHT);
  expect(probeCalls()).toBe(20);
});

test("waiting on another caller's id holds no slot: the rest still probe, and it then answers", async () => {
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  serve(
    () => json([]),
    async (id) => {
      if (id === "slow") await held;
      return json(pooled(id));
    },
  );
  // A asks for `slow`, whose answer is held back.
  const a = b.probeKaspaRocketListing(kr(), ["slow"], "slow");
  await new Promise((r) => setTimeout(r, 20));
  // B wants `slow` too (A's, in flight: B waits on it, never asks again)
  // and six ids of its own, more than the slots left.
  const mine = Array.from({ length: 6 }, (_, i) => `m${i}`);
  let bDone = false;
  const bAsk = b
    .probeKaspaRocketListing(kr(), ["slow", ...mine], undefined)
    .then((r) => ((bDone = true), r));
  for (
    let i = 0;
    i < 50 && (probeCalls() < 1 + mine.length || probesOpen > 1);
    i++
  ) {
    await new Promise((r) => setTimeout(r, 10));
  }
  // B's own ids all went out while `slow` was still open, and B waits.
  expect(probedIds()).toEqual(["m0", "m1", "m2", "m3", "m4", "m5", "slow"]);
  expect(probesOpen).toBe(1);
  expect(bDone).toBe(false);
  expect(probesPeak).toBeLessThanOrEqual(b.KASPAROCKET_PROBES_IN_FLIGHT);
  release();
  const [fromA, fromB] = await Promise.all([a, bAsk]);
  expect(fromA.get("slow")).toBe("lp-slow");
  expect(fromB.get("slow")).toBe("lp-slow");
  expect(fromB.size).toBe(1 + mine.length);
  // `slow` was asked once, by A.
  expect(calls.filter((u) => u.endsWith("/by-token/slow"))).toHaveLength(1);
  // Every slot came back: a fresh batch still gets all of them.
  probesPeak = 0;
  await b.probeKaspaRocketListing(
    kr(),
    Array.from({ length: 8 }, (_, i) => `z${i}`),
    undefined,
  );
  expect(probesPeak).toBe(b.KASPAROCKET_PROBES_IN_FLIGHT);
});

test("fetches the catalogue once and reuses it within the TTL", async () => {
  serve(
    () => json([token("a"), token("b")]),
    (id) => json(id === "a" ? pooled(id) : []),
  );
  // Before the first answer: the cache is stamped no earlier than this.
  const t0 = realNow();
  // Two screens asking at once share one request.
  const [one, two] = await Promise.all([
    b.probeKaspaRocketCatalogue(kr()),
    b.probeKaspaRocketCatalogue(kr()),
  ]);
  expect(one).toEqual(two);
  expect(catalogueCalls()).toBe(1);
  expect(probeCalls()).toBe(2);
  // Within the TTL: no request at all, catalogue or probe.
  Date.now = () => t0 + b.KASPAROCKET_POOL_TTL_MS - 1;
  expect(await b.probeKaspaRocketCatalogue(kr())).toEqual(one);
  expect(calls).toHaveLength(3);
  // Past it: asked again, once.
  Date.now = () => t0 + b.KASPAROCKET_POOL_TTL_MS + 60_000;
  await b.probeKaspaRocketCatalogue(kr());
  expect(catalogueCalls()).toBe(2);
});

test("a failing catalogue fetch keeps the previous listing and does not throw", async () => {
  let fail: "no" | "reject" | "500" = "no";
  serve(
    () =>
      fail === "reject"
        ? Promise.reject(new TypeError("offline"))
        : fail === "500"
          ? Promise.resolve(new Response("boom", { status: 500 }))
          : json([token("a")]),
    (id) => json(pooled(id)),
  );
  // Never answered: undefined, not a throw (the picker stays holdings-only).
  fail = "reject";
  await expect(b.probeKaspaRocketCatalogue(kr())).resolves.toBeUndefined();
  expect(catalogueCalls()).toBeLessThanOrEqual(SDK_ATTEMPTS);
  fail = "no";
  const t0 = realNow();
  const first = await b.probeKaspaRocketCatalogue(kr());
  expect(first?.map((t) => t.tokenId)).toEqual(["a"]);
  for (const how of ["reject", "500"] as const) {
    fail = how;
    Date.now = () => t0 + b.KASPAROCKET_POOL_TTL_MS + 60_000;
    const before = catalogueCalls();
    await expect(b.probeKaspaRocketCatalogue(kr())).resolves.toEqual(first);
    // One ask per pass, within the SDK's own bounded retry: no storm.
    expect(catalogueCalls() - before).toBeGreaterThanOrEqual(1);
    expect(catalogueCalls() - before).toBeLessThanOrEqual(SDK_ATTEMPTS);
  }

  // The hook: a first failure renders as no catalogue, quietly.
  b.clearKaspaRocketPools();
  Date.now = realNow;
  fail = "reject";
  const view = await render("mainnet", true);
  await view.settle();
  expect(view.latest()).toBeUndefined();
  await view.unmount();
  expect(rejections).toEqual([]);
});

test("no request while the gate is off: flag, network or proxy token", async () => {
  serve(
    () => json([token("a")]),
    (id) => json(pooled(id)),
  );
  expect(b.kaspaRocketCatalogueKey("mainnet", false)).toBeNull();
  expect(b.kaspaRocketCatalogueKey("testnet-10", true)).toBeNull();
  expect(b.kaspaRocketCatalogueKey(undefined, true)).toBeNull();
  gate.__rocketConfigured = false;
  expect(b.kaspaRocketCatalogueKey("mainnet", true)).toBeNull();

  for (const [configured, networkId, enabled] of [
    [true, "mainnet", false],
    [true, "testnet-10", true],
    [false, "mainnet", true],
  ] as const) {
    gate.__rocketConfigured = configured;
    const view = await render(networkId, enabled);
    await view.settle();
    expect(view.latest()).toBeUndefined();
    await view.unmount();
  }
  expect(calls).toEqual([]);

  // Control: with the gate on, the same render does ask.
  gate.__rocketConfigured = true;
  const view = await render("mainnet", true);
  await view.settle();
  expect(view.latest()?.map((t) => t.tokenId)).toEqual(["a"]);
  await view.unmount();
  expect(catalogueCalls()).toBe(1);
});

test("a catalogue row shows on the KaspaRocket tab, not on a lineage tab", () => {
  const row = {
    chain: "kaspa",
    family: "kcc20-standard" as const,
    address: "cat",
    onlyOn: "kasparocket" as const,
  };
  const coverage = { kasparocket: new Set(["cat"]) };
  expect(b.inFamily(row, "all", coverage)).toBe(true);
  expect(b.inFamily(row, "kasparocket", coverage)).toBe(true);
  expect(b.inFamily(row, "kcc20-standard", coverage)).toBe(false);
  expect(b.inFamily(row, "kron-legacy", coverage)).toBe(false);
  expect(b.hasFamilyRow([row], "kasparocket", coverage)).toBe(true);
  expect(b.hasFamilyRow([row], "kcc20-standard", coverage)).toBe(false);
  // A Braid row keeps its lineage tab.
  const braid = { ...row, onlyOn: undefined };
  expect(b.inFamily(braid, "kcc20-standard", coverage)).toBe(true);
});
