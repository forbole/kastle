import fs from "node:fs";
import path from "node:path";
import { createRequire, registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { test, expect } from "@playwright/test";
import { Window } from "happy-dom";
import { BRAID_PROVIDER } from "@/lib/braid/constants";
import { KASPAROCKET_PROVIDER } from "@/lib/kasparocket/config";
import type {
  L1Leg,
  L1Listings,
  L1Provider,
  L1ProviderId,
} from "@/hooks/swap/l1Providers";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// lib/utils (formatFiatAmount, which ui.tsx's formatUsd wraps) reaches network
// logos and package.json; stub images as their path and load JSON as JSON.
registerHooks({
  load(url, context, next) {
    if (url.endsWith(".json"))
      return next(url, { ...context, importAttributes: { type: "json" } });
    if (!/\.(svg|png)$/.test(url)) return next(url, context);
    return {
      format: "commonjs",
      source: `module.exports = ${JSON.stringify(url)};`,
      shortCircuit: true,
    };
  },
});
const { formatFiatAmount } = await import("@/lib/utils");
const nodeRequire = createRequire(import.meta.url);
const React = nodeRequire("react");
const { createRoot } = nodeRequire("react-dom/client");
const { act } = React;

/** Transpiles a real source file and evaluates it with `stubs` as its imports. */
function loadModule(file: string, stubs: Record<string, unknown>) {
  const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  });
  const module = { exports: {} as any };
  new Function("require", "module", "exports", outputText)(
    (id: string) => {
      if (!(id in stubs)) throw new Error(`unexpected runtime import ${id}`);
      return stubs[id];
    },
    module,
    module.exports,
  );
  return module.exports;
}

// A default import of a stub: esModuleInterop unwraps only an ES-module-shaped object.
const esm = (d: unknown) => ({ __esModule: true, default: d });
/** An image import as the bundler emits it: its path under the repo, which must exist. */
const asset = (id: string) => {
  const rel = id.replace(/^@\//, "");
  if (!fs.existsSync(path.join(__dirname, "..", rel)))
    throw new Error(`missing asset ${id}`);
  return esm(`/${rel}`);
};

// The extension's own network enum, not kaspa-web3's.
const NetworkType = { Mainnet: "mainnet", TestnetT10: "testnet-10" };
const l1 = loadModule("hooks/swap/l1Providers.ts", {
  react: React,
  "./l1Types": loadModule("hooks/swap/l1Types.ts", {}),
  "@/contexts/SettingsContext": { NetworkType },
  "@/lib/braid/constants": { BRAID_PROVIDER },
  "@/lib/kasparocket/config": { KASPAROCKET_PROVIDER },
  "@/assets/images/providers/braid-logo.svg": asset(
    "@/assets/images/providers/braid-logo.svg",
  ),
  "@/assets/images/providers/kron-logo.png": asset(
    "@/assets/images/providers/kron-logo.png",
  ),
  "@/assets/images/providers/kasseal-logo.png": asset(
    "@/assets/images/providers/kasseal-logo.png",
  ),
  "@/assets/images/providers/kasparocket-logo.png": asset(
    "@/assets/images/providers/kasparocket-logo.png",
  ),
}) as typeof import("@/hooks/swap/l1Providers");
const { L1_PROVIDERS, hasL1Route, kronListing, useL1Provider } = l1;

const Icon = () => null;
// The provider sheet's row, as Swap.tsx draws each L1 provider.
const { ProviderRow } = loadModule("components/swap-bridge/ui.tsx", {
  react: React,
  "react/jsx-runtime": nodeRequire("react/jsx-runtime"),
  "tailwind-merge": nodeRequire("tailwind-merge"),
  "react-router-dom": { useNavigate: () => () => {} },
  "lucide-react": {
    AlertCircle: Icon,
    ArrowRight: Icon,
    ArrowUpDown: Icon,
    Check: Icon,
    Search: Icon,
  },
  "@/assets/images/network-logos/kaspa.svg": esm(""),
  "@/components/Layer2AssetImage": esm(Icon),
  "@/components/Toast": esm({}),
  "@/components/dashboard/ClipboardCopy": esm(Icon),
  "@/hooks/useStorageState": esm(() => [[], async () => {}, false]),
  viem: { BaseError: class BaseError extends Error {} },
  "@/lib/format-amount": { formatAmount: String },
  "@/lib/utils": { formatFiatAmount },
  "/node_modules/flag-icons/css/flag-icons.min.css": {},
});

const jsxRuntime = nodeRequire("react/jsx-runtime");
const feeSummary = loadModule("components/swap-bridge/swap-fee-summary.tsx", {
  react: React,
  "react/jsx-runtime": jsxRuntime,
  "@/lib/format-amount": { formatAmount: String },
});
// The screen's L1 sheet rows, over the real ProviderRow, FeeRow and registry helpers.
const { L1ProviderRows, L1FeeRows } = loadModule(
  "components/swap-bridge/l1Rows.tsx",
  {
    react: React,
    "react/jsx-runtime": jsxRuntime,
    "@/components/swap-bridge/swap-fee-summary": feeSummary,
    "@/components/swap-bridge/ui": { ProviderRow },
    "@/hooks/swap/l1Providers": { isL1Enabled: l1.isL1Enabled },
    "@/lib/format-amount": { formatAmount: String },
  },
) as typeof import("@/components/swap-bridge/l1Rows");

const MAIN = NetworkType.Mainnet;
const TESTNET = NetworkType.TestnetT10;

const CURVE_ID = "c".repeat(64);
const GRAD_ID = "d".repeat(64);
const UNLISTED_ID = "e".repeat(64);

const KAS: L1Leg = { type: "KAS" };
const CURVE: L1Leg = { type: "KCC20", covenantId: CURVE_ID };
const GRAD: L1Leg = { type: "KCC20", covenantId: GRAD_ID };
const UNLISTED: L1Leg = { type: "KCC20", covenantId: UNLISTED_ID };

// The screen's own "kronMarkets" download: curve tokens in the array, a
// graduated token only on `graduated`, as fetchKronMarkets returns them.
const KRON_MARKETS = Object.assign(
  [{ covenantId: CURVE_ID, curveCovenantId: "a".repeat(64), tick: "CURVE" }],
  { graduated: [{ covenantId: GRAD_ID }] },
) as unknown as Parameters<typeof kronListing>[0];
const KRON = kronListing(KRON_MARKETS);

const provider = (id: L1ProviderId) =>
  L1_PROVIDERS.find((p: L1Provider) => p.id === id)!;
const supporting = (
  a?: L1Leg,
  b?: L1Leg,
  networkId?: string,
  listings?: L1Listings,
) =>
  L1_PROVIDERS.filter((p: L1Provider) =>
    p.supports(a, b, networkId, listings),
  ).map((p: L1Provider) => p.id);

const DOM_GLOBALS = ["window", "document", "IS_REACT_ACT_ENVIRONMENT"];
const saved = new Map<string, PropertyDescriptor | undefined>();

// The worker is shared with other specs: leave no fake DOM behind.
test.afterEach(() => {
  for (const [k, d] of saved) {
    if (d) Object.defineProperty(globalThis, k, d);
    else delete (globalThis as any)[k];
  }
  saved.clear();
});

type Props = { a?: L1Leg; b?: L1Leg; networkId?: string; l?: L1Listings };

/** Mounts useL1Provider in a happy-dom document; `id()` reads the provider it returns. */
async function mountProvider(props: Props) {
  const win = new Window();
  for (const k of DOM_GLOBALS) {
    if (!saved.has(k))
      saved.set(k, Object.getOwnPropertyDescriptor(globalThis, k));
  }
  Object.assign(globalThis, {
    window: win,
    document: win.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  let latest: [L1ProviderId, (id: L1ProviderId) => void] | undefined;
  const Probe = ({ a, b, networkId, l }: Props) => {
    latest = useL1Provider(a, b, networkId, l);
    return null;
  };
  const root = createRoot(win.document.createElement("div"));
  await act(async () => root.render(React.createElement(Probe, props)));
  return {
    id: () => latest![0],
    choose: (id: L1ProviderId) => act(async () => latest![1](id)),
    setPair: (next: Props) =>
      act(async () => root.render(React.createElement(Probe, next))),
    unmount: () => act(async () => root.unmount()),
  };
}

test("Kasseal is listed first, then KaspaRocket, KRON, Braid", () => {
  expect(L1_PROVIDERS.map((p: L1Provider) => [p.id, p.name])).toEqual([
    ["kasseal", "Kasseal"],
    ["kasparocket", "KaspaRocket"],
    ["kron", "KRON"],
    ["braid", "Braid"],
  ]);
});

test("every provider that can be enabled carries a mark: none ships anonymous", () => {
  const allOn = new Proxy({}, { get: () => true }) as Parameters<
    typeof l1.isL1Enabled
  >[1];
  const enabled = L1_PROVIDERS.filter((p: L1Provider) =>
    l1.isL1Enabled(p, allOn),
  );
  expect(enabled).toHaveLength(L1_PROVIDERS.length);
  for (const p of enabled)
    expect(p.image?.trim(), `${p.id} has no image`).toBeTruthy();
});

test("each provider row draws the provider's own mark beside its name", async () => {
  const win = new Window();
  for (const k of DOM_GLOBALS)
    if (!saved.has(k))
      saved.set(k, Object.getOwnPropertyDescriptor(globalThis, k));
  Object.assign(globalThis, {
    window: win,
    document: win.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const host = win.document.createElement("div");
  const root = createRoot(host);
  await act(async () =>
    root.render(
      L1_PROVIDERS.map((p: L1Provider) =>
        React.createElement(ProviderRow, {
          key: p.id,
          image: p.image,
          name: p.name,
          subtitle: "-",
          selected: false,
          onClick: () => {},
        }),
      ),
    ),
  );
  const rows = Array.from(host.querySelectorAll("button")).map((b: any) => {
    const img = b.querySelector("img");
    return {
      name: b.querySelector("span")?.textContent,
      src: img?.getAttribute("src"),
      // Decorative: the name is rendered beside it.
      alt: img?.getAttribute("alt"),
    };
  });
  expect(rows).toEqual([
    {
      name: "Kasseal",
      src: "/assets/images/providers/kasseal-logo.png",
      alt: "",
    },
    {
      name: "KaspaRocket",
      src: "/assets/images/providers/kasparocket-logo.png",
      alt: "",
    },
    { name: "KRON", src: "/assets/images/providers/kron-logo.png", alt: "" },
    { name: "Braid", src: "/assets/images/providers/braid-logo.svg", alt: "" },
  ]);
  for (const r of rows.filter((r) => r.src))
    expect(fs.existsSync(path.join(__dirname, "..", r.src!.slice(1)))).toBe(
      true,
    );
  await act(async () => root.unmount());
});

test("KRON's listing is the screen's curve markets: a graduated token is absent", () => {
  expect([...KRON!]).toEqual([CURVE_ID]);
  expect(KRON!.has(GRAD_ID)).toBe(false);
  // No download yet: KRON's listing is unknown, not empty.
  expect(kronListing(undefined)).toBeUndefined();
});

test("a curve token: KRON routes it, Braid only once Braid lists it", async () => {
  const kronOnly = { kron: KRON };
  expect(provider("kron").supports(KAS, CURVE, MAIN, kronOnly)).toBe(true);
  expect(provider("kron").supports(CURVE, KAS, MAIN, kronOnly)).toBe(true);
  expect(provider("braid").supports(KAS, CURVE, MAIN, kronOnly)).toBe(false);
  expect(supporting(KAS, CURVE, MAIN, kronOnly)).toEqual(["kron"]);

  const both = { kron: KRON, braid: new Set([CURVE_ID]) };
  expect(supporting(KAS, CURVE, MAIN, both)).toEqual(["kron", "braid"]);

  // KRON is the default for a pair both providers route.
  const ui = await mountProvider({
    a: KAS,
    b: CURVE,
    networkId: MAIN,
    l: both,
  });
  expect(ui.id()).toBe("kron");
  await ui.setPair({ a: CURVE, b: KAS, networkId: MAIN, l: kronOnly });
  expect(ui.id()).toBe("kron");
  await ui.unmount();
});

test("a graduated token: KRON refuses it, Braid routes it", async () => {
  const listings = { kron: KRON, braid: new Set([GRAD_ID]) };
  expect(provider("kron").supports(KAS, GRAD, MAIN, listings)).toBe(false);
  expect(provider("braid").supports(KAS, GRAD, MAIN, listings)).toBe(true);
  expect(provider("braid").supports(GRAD, KAS, MAIN, listings)).toBe(true);
  expect(supporting(KAS, GRAD, MAIN, listings)).toEqual(["braid"]);
  expect(hasL1Route(GRAD, KAS, MAIN, listings)).toBe(true);

  const ui = await mountProvider({
    a: KAS,
    b: GRAD,
    networkId: MAIN,
    l: listings,
  });
  expect(ui.id()).toBe("braid");
  await ui.setPair({ a: GRAD, b: KAS, networkId: MAIN, l: listings });
  expect(ui.id()).toBe("braid");
  // Back to a curve token Braid does not list: KRON again.
  await ui.setPair({ a: KAS, b: CURVE, networkId: MAIN, l: listings });
  expect(ui.id()).toBe("kron");
  await ui.unmount();
});

test("a pair no provider supports falls back to KRON without throwing", async () => {
  const listings = { kron: KRON, braid: new Set([GRAD_ID]) };
  const pairs: [L1Leg | undefined, L1Leg | undefined][] = [
    [KAS, UNLISTED],
    [UNLISTED, KAS],
    [KAS, KAS],
    [CURVE, GRAD],
    [KAS, undefined],
    // An EVM leg is no L1 leg at all.
    [undefined, GRAD],
  ];
  for (const [a, b] of pairs) {
    expect(hasL1Route(a, b, MAIN, listings)).toBe(false);
    expect(supporting(a, b, MAIN, listings)).toEqual([]);
  }
  // Listings still unknown: nothing is offered either.
  expect(hasL1Route(KAS, CURVE, MAIN, undefined)).toBe(false);
  expect(hasL1Route(KAS, GRAD, MAIN, {})).toBe(false);

  const ui = await mountProvider({
    a: KAS,
    b: UNLISTED,
    networkId: MAIN,
    l: listings,
  });
  expect(ui.id()).toBe("kron");
  await ui.setPair({ a: undefined, b: undefined, networkId: MAIN });
  expect(ui.id()).toBe("kron");
  await ui.unmount();
});

test("off mainnet Braid is not offered, even for a token it lists", async () => {
  const listings = {
    kron: KRON,
    braid: new Set([CURVE_ID, GRAD_ID]),
  };
  for (const net of [TESTNET, undefined]) {
    expect(provider("braid").supports(KAS, GRAD, net, listings)).toBe(false);
    expect(provider("braid").supports(KAS, CURVE, net, listings)).toBe(false);
    expect(supporting(KAS, CURVE, net, listings)).toEqual(["kron"]);
    expect(hasL1Route(KAS, GRAD, net, listings)).toBe(false);
  }

  const ui = await mountProvider({
    a: KAS,
    b: GRAD,
    networkId: TESTNET,
    l: listings,
  });
  expect(ui.id()).toBe("kron");
  await ui.setPair({ a: KAS, b: GRAD, networkId: MAIN, l: listings });
  expect(ui.id()).toBe("braid");
  await ui.unmount();
});

test("a Braid choice holds while Braid routes the pair, and returns once it does again", async () => {
  const both = { kron: KRON, braid: new Set([CURVE_ID]) };
  const ui = await mountProvider({
    a: KAS,
    b: CURVE,
    networkId: MAIN,
    l: both,
  });
  expect(ui.id()).toBe("kron");
  await ui.choose("braid");
  expect(ui.id()).toBe("braid");
  // Braid stops listing it: KRON stands in, the choice is not forgotten.
  await ui.setPair({ a: KAS, b: CURVE, networkId: MAIN, l: { kron: KRON } });
  expect(ui.id()).toBe("kron");
  await ui.setPair({ a: CURVE, b: KAS, networkId: MAIN, l: both });
  expect(ui.id()).toBe("braid");
  await ui.unmount();
});

/** Renders `el` into a fresh happy-dom document. */
async function render(el: unknown) {
  const win = new Window();
  for (const k of DOM_GLOBALS)
    if (!saved.has(k))
      saved.set(k, Object.getOwnPropertyDescriptor(globalThis, k));
  Object.assign(globalThis, {
    window: win,
    document: win.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const host = win.document.createElement("div");
  const root = createRoot(host);
  await act(async () => root.render(el));
  return { host, unmount: () => act(async () => root.unmount()) };
}

const FLAGS = {} as Parameters<NonNullable<L1Provider["enabled"]>>[0];
const fakeProvider = (id: string, enabled?: () => boolean): L1Provider => ({
  id,
  name: id.toUpperCase(),
  image: `/${id}.png`,
  supports: () => true,
  enabled,
});

/** The sheet's rows as the user sees them: name, subtitle, greyed or not. */
async function sheetRows(props: Record<string, unknown>) {
  const { host, unmount } = await render(
    React.createElement(L1ProviderRows, {
      flags: FLAGS,
      currentId: "kron",
      onPick: () => {},
      ...props,
    }),
  );
  const rows = Array.from(host.querySelectorAll("button")).map((b: any) => {
    const spans = b.querySelectorAll("div > span");
    return {
      name: spans[0]?.textContent,
      subtitle: spans[1]?.textContent,
      disabled: b.disabled,
    };
  });
  await unmount();
  return rows;
}

test("a provider whose flag is off has no sheet row; one whose flag is on does", async () => {
  const off = fakeProvider("off", () => false);
  const on = fakeProvider("on", () => true);
  const rows = await sheetRows({
    providers: [provider("kron"), off, on],
    supporting: [provider("kron"), off, on],
  });
  expect(rows.map((r) => r.name)).toEqual(["KRON", "ON"]);
});

test("an enabled provider that does not route the pair keeps its greyed Unsupported Pair row", async () => {
  const on = fakeProvider("on", () => true);
  const rows = await sheetRows({
    providers: [provider("kron"), provider("braid"), on],
    // Only KRON routes it: Braid (no flag) and ON are enabled but unlisted.
    supporting: [provider("kron")],
    rate: "1 KAS ≈ 2 CURVE",
  });
  expect(rows).toEqual([
    { name: "KRON", subtitle: "1 KAS ≈ 2 CURVE", disabled: false },
    { name: "Braid", subtitle: "Unsupported Pair", disabled: true },
    { name: "ON", subtitle: "Unsupported Pair", disabled: true },
  ]);
});

/** The Est. Fee rows an L1 handler's feeLines draw: label, value, note. */
async function feeRows(lines: unknown[]) {
  const { host, unmount } = await render(
    React.createElement(L1FeeRows, { lines }),
  );
  const rows = Array.from(host.children).map((row: any) => {
    const [label, value] = row.querySelectorAll("div > span");
    return {
      label: label?.textContent,
      value: value?.textContent,
      note: row.querySelector(":scope > span")?.textContent,
    };
  });
  await unmount();
  return rows;
}

test("the handler's feeLines draw the fee rows: network first, one row per other fee, Kastle left to the summary", async () => {
  const line = (name: string, display: string, hint: string) => ({
    name,
    symbol: "KAS",
    display,
    hint,
  });
  // Braid's own lines, as useBraidSwap returns them on a sell.
  expect(
    await feeRows([
      line("Network", "At most 0.2 KAS", "Set when the deposit is built"),
      line("Kastle", "0.1 KAS", "Kastle fee"),
      line("Braid", "0.3 KAS", "Router fee"),
    ]),
  ).toEqual([
    {
      label: "Network fees",
      value: "At most 0.2 KAS",
      note: "Set when the deposit is built",
    },
    { label: "Braid fees", value: "0.3 KAS", note: "Router fee" },
  ]);
  // Any other provider's names: nothing in the rows is Braid's.
  expect(
    await feeRows([
      line("Seal", "0.4 KAS", "Pool fee"),
      line("Network", "0.01 KAS", "Paid to miners"),
    ]),
  ).toEqual([
    { label: "Network fees", value: "0.01 KAS", note: "Paid to miners" },
    { label: "Seal fees", value: "0.4 KAS", note: "Pool fee" },
  ]);
  // No network line yet: the row stays, as "-".
  expect(await feeRows([])).toEqual([
    { label: "Network fees", value: "-", note: undefined },
  ]);
});

test.describe("KaspaRocket", () => {
  const rocket = () => provider("kasparocket");
  const LISTED = { kasparocket: new Set([CURVE_ID]) } as L1Listings;
  const ON = { isKaspaRocketEnabled: true } as typeof FLAGS;

  test("routes a pooled token on mainnet, either way round", () => {
    expect(rocket().supports(KAS, CURVE, MAIN, LISTED)).toBe(true);
    expect(rocket().supports(CURVE, KAS, MAIN, LISTED)).toBe(true);
  });

  test("off mainnet it does not route, even a pooled token", () => {
    expect(rocket().supports(KAS, CURVE, TESTNET, LISTED)).toBe(false);
  });

  test("an unknown listing, or one without the token, does not route", () => {
    expect(rocket().supports(KAS, CURVE, MAIN, {})).toBe(false);
    expect(rocket().supports(KAS, CURVE, MAIN, undefined)).toBe(false);
    // A token whose pool is null is absent from the set.
    expect(
      rocket().supports(KAS, CURVE, MAIN, { kasparocket: new Set<string>() }),
    ).toBe(false);
  });

  test("flag off (or no proxy token): no sheet row at all", async () => {
    const rows = await sheetRows({
      providers: [provider("kron"), rocket()],
      supporting: [provider("kron"), rocket()],
      flags: { isKaspaRocketEnabled: false },
    });
    expect(rows.map((r) => r.name)).toEqual(["KRON"]);
  });

  test("flag on but unknown listing or testnet: KRON stays the route, the row greyed", async () => {
    for (const [networkId, listings] of [
      [MAIN, {}],
      [TESTNET, LISTED],
    ] as const) {
      const supporting = L1_PROVIDERS.filter((p: L1Provider) =>
        p.supports(KAS, CURVE, networkId, { ...listings, kron: KRON }),
      );
      expect(supporting).not.toContain(rocket());
      const rows = await sheetRows({
        providers: [provider("kron"), rocket()],
        supporting,
        flags: ON,
      });
      expect(rows.find((r) => r.name === "KaspaRocket")).toMatchObject({
        subtitle: "Unsupported Pair",
        disabled: true,
      });
    }
  });

  test("flag on and listed on mainnet: its row is selectable", async () => {
    const rows = await sheetRows({
      providers: [rocket()],
      supporting: [rocket()],
      flags: ON,
      currentId: "kasparocket",
    });
    expect(rows).toEqual([
      { name: "KaspaRocket", subtitle: undefined, disabled: false },
    ]);
  });
});

test.describe("an unknown flag hides a money-moving provider", () => {
  // Both providers and KRON list the curve token on mainnet.
  const ALL_LISTED = {
    kasseal: new Set([CURVE_ID]),
    kasparocket: new Set([CURVE_ID]),
    kron: KRON,
  } as L1Listings;
  const realSheet = async (flags: Record<string, unknown>) => {
    const rows = await sheetRows({
      providers: L1_PROVIDERS,
      supporting: L1_PROVIDERS.filter((p: L1Provider) =>
        p.supports(KAS, CURVE, MAIN, ALL_LISTED),
      ),
      flags,
    });
    return rows.map((r) => r.name);
  };

  test("isKassealEnabled undefined: no Kasseal row", async () => {
    const names = await realSheet({
      isKassealEnabled: undefined,
      isKaspaRocketEnabled: true,
    });
    expect(names).not.toContain("Kasseal");
    expect(names).toContain("KaspaRocket");
  });

  test("isKaspaRocketEnabled undefined: no KaspaRocket row", async () => {
    const names = await realSheet({
      isKassealEnabled: true,
      isKaspaRocketEnabled: undefined,
    });
    expect(names).not.toContain("KaspaRocket");
    expect(names).toContain("Kasseal");
  });

  test("both flags false: neither row, and KRON still routes the pair", async () => {
    const supporting = L1_PROVIDERS.filter((p: L1Provider) =>
      p.supports(KAS, CURVE, MAIN, ALL_LISTED),
    );
    const rows = await sheetRows({
      providers: L1_PROVIDERS,
      supporting,
      flags: { isKassealEnabled: false, isKaspaRocketEnabled: false },
    });
    const names = rows.map((r) => r.name);
    expect(names).not.toContain("Kasseal");
    expect(names).not.toContain("KaspaRocket");
    expect(rows.find((r) => r.name === "KRON")).toMatchObject({
      disabled: false,
    });
  });

  test("both flags true: Kasseal first, KaspaRocket after", async () => {
    const names = await realSheet({
      isKassealEnabled: true,
      isKaspaRocketEnabled: true,
    });
    expect(names.slice(0, 2)).toEqual(["Kasseal", "KaspaRocket"]);
  });

  test("a provider with no enabled field still renders", async () => {
    const plain = fakeProvider("plain");
    expect(plain.enabled).toBeUndefined();
    const rows = await sheetRows({
      providers: [plain],
      supporting: [plain],
      flags: {},
    });
    expect(rows.map((r) => r.name)).toEqual(["PLAIN"]);
  });
});

test.describe("the confirm label while a swap is settling", () => {
  test("is exactly 'A {provider} swap is settling now.' with the registry's name", () => {
    expect(l1.l1SettlingLabel("braid")).toBe("A Braid swap is settling now.");
    expect(l1.l1SettlingLabel("kasparocket")).toBe(
      "A KaspaRocket swap is settling now.",
    );
    expect(l1.l1SettlingLabel("kasseal")).toBe(
      "A Kasseal swap is settling now.",
    );
    expect(l1.l1SettlingLabel("kron")).toBe("A KRON swap is settling now.");
  });

  test("no provider's settling label carries a provider-specific suffix", () => {
    expect(L1_PROVIDERS.length).toBeGreaterThan(0);
    for (const p of L1_PROVIDERS as readonly L1Provider[]) {
      const label = l1.l1SettlingLabel(p.id);
      expect(label).toBe(`A ${p.name} swap is settling now.`);
      // Nothing after the sentence: no "Check Activity.", no pair wording.
      expect(label.slice(`A ${p.name}`.length)).toBe(" swap is settling now.");
    }
    // No L1 hook hands the screen a label of its own, and the screen reads
    // only the shared one.
    const src = (f: string) =>
      fs.readFileSync(path.join(__dirname, "..", f), "utf8");
    for (const hook of [
      "hooks/swap/l1Types.ts",
      "hooks/swap/useBraidSwap.ts",
      "hooks/swap/useKassealSwap.ts",
      "hooks/swap/useKaspaRocketSwap.ts",
    ])
      expect(src(hook)).not.toContain("pendingCopy");
    expect(src("components/screens/Swap.tsx")).toMatch(
      /label=\{l1\?\.pending \? l1SettlingLabel\(l1ProviderId\) : undefined\}/,
    );
  });
});
