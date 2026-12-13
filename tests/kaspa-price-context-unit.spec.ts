import { test, expect } from "@playwright/test";
import { build, type Plugin } from "esbuild";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Window } from "happy-dom";

// The real KaspaPriceProvider, rendered under happy-dom. Stubbed: @sentry/react
// (records captures and breadcrumbs), the WXT auto-import `useEffect` (esbuild
// `inject` of the bundled React's own), and the auto-import `storage`, a free
// identifier read from globalThis.storage per test. fetch is replaced per test.
type Bundle = typeof import("@/contexts/KaspaPriceContext") & {
  React: typeof import("react");
  createRoot: typeof import("react-dom/client").createRoot;
  captured: unknown[];
  crumbs: {
    category?: string;
    level?: string;
    message?: string;
    data?: unknown;
  }[];
};

let b: Bundle;

const repo = path.resolve(import.meta.dirname, "..");
const STUB = "kaspa-price-stub";
const AUTO_IMPORTS = "kaspa-price-auto-imports";
const STUBS: Record<string, string> = {
  "@sentry/react": `
    export const captured = [];
    export const crumbs = [];
    export const captureException = (e) => void captured.push(e);
    export const addBreadcrumb = (c) => void crumbs.push(c);`,
  [AUTO_IMPORTS]: `export { useEffect } from "react";`,
};
const stubs: Plugin = {
  name: STUB,
  setup(p) {
    p.onResolve({ filter: /.*/ }, (args) =>
      args.path in STUBS ? { path: args.path, namespace: STUB } : undefined,
    );
    p.onLoad({ filter: /.*/, namespace: STUB }, (args) => ({
      contents: STUBS[args.path],
      loader: "js",
      resolveDir: repo,
    }));
  },
};

test.beforeAll(async () => {
  // react-dom decides "server or browser" once, at import.
  const win = new Window();
  Object.assign(globalThis, {
    window: win,
    document: win.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const outfile = path.join(tmpdir(), `kaspa-price-${process.pid}.mjs`);
  await build({
    stdin: {
      contents: [
        `export * from "@/contexts/KaspaPriceContext";`,
        `export * as React from "react";`,
        `export { createRoot } from "react-dom/client";`,
        `export { captured, crumbs } from "@sentry/react";`,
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
    inject: [AUTO_IMPORTS],
    plugins: [stubs],
    logLevel: "error",
  });
  b = (await import(pathToFileURL(outfile).href)) as Bundle;
});

const NO_SPACE = new Error(
  "IO error: .../000003.log: FILE_ERROR_NO_SPACE (ChromeMethodBFE: 3::WritableFileAppend::8)",
);
const READ_FAIL = new Error("IO error: .../000003.log: read failed");
// [priceLast2Day, priceLast1Day, priceCurrent]
const PRICES = {
  prices: [
    [1, 0.1],
    [2, 0.11],
    [3, 0.12],
  ],
};

const realFetch = globalThis.fetch;
const hadStorage = "storage" in globalThis;
const realStorage = (globalThis as { storage?: unknown }).storage;
let fetches: number;

function useStorage({ readFails = false, writeFails = false }) {
  (globalThis as { storage?: unknown }).storage = {
    getItem: async (_k: string, opts?: { fallback?: unknown }) => {
      if (readFails) throw READ_FAIL;
      return opts?.fallback ?? null;
    },
    setItem: async () => {
      if (writeFails) throw NO_SPACE;
    },
    removeItem: async () => {},
  };
}

function mockFetch(answer: () => Response) {
  globalThis.fetch = (async () => {
    fetches++;
    return answer();
  }) as typeof fetch;
}

test.beforeEach(() => {
  b.captured.length = 0;
  b.crumbs.length = 0;
  fetches = 0;
});
test.afterEach(() => {
  globalThis.fetch = realFetch;
  if (hadStorage) (globalThis as { storage?: unknown }).storage = realStorage;
  else delete (globalThis as { storage?: unknown }).storage;
});

async function render() {
  const { React, createRoot, KaspaPriceContext, KaspaPriceProvider } = b;
  let latest = { kaspaPrice: -1, lastDayKaspaPrice: -1 };
  const Probe = () => {
    latest = React.useContext(KaspaPriceContext);
    return null;
  };
  const root = createRoot(document.createElement("div"));
  await React.act(async () =>
    root.render(
      React.createElement(KaspaPriceProvider, null, React.createElement(Probe)),
    ),
  );
  /** Lets the mount's reads and fetch settle (in act). */
  const settle = async () => {
    for (let i = 0; i < 10; i++)
      await React.act(() => new Promise((r) => setTimeout(r, 10)));
  };
  return {
    price: () => latest,
    settle,
    unmount: () => React.act(async () => root.unmount()),
  };
}

test("(a) a full disk on the cache write still lands the price and files a breadcrumb, not an error", async () => {
  useStorage({ writeFails: true });
  mockFetch(() => Response.json(PRICES));
  const r = await render();
  await r.settle();
  await r.unmount();

  expect(fetches).toBe(1);
  expect(r.price()).toEqual({ kaspaPrice: 0.12, lastDayKaspaPrice: 0.1 });
  expect(b.captured).not.toContain(NO_SPACE);
  expect(b.captured).toEqual([]);
  expect(b.crumbs).toContainEqual(
    expect.objectContaining({
      category: "storage",
      level: "warning",
      data: { name: "Error", message: NO_SPACE.message },
    }),
  );
});

test("(b) negative control: a 500 from the price endpoint is still captured and leaves the price as it was", async () => {
  useStorage({});
  mockFetch(() => new Response("down", { status: 500 }));
  const r = await render();
  await r.settle();
  await r.unmount();

  expect(fetches).toBe(1);
  expect(r.price()).toEqual({ kaspaPrice: 0, lastDayKaspaPrice: 0 });
  expect(b.captured).toHaveLength(1);
  expect(String(b.captured[0])).toContain("HTTP error! status: 500");
  expect(b.crumbs).toEqual([]);
});

test("(c) a failed cache read is a miss: the live price still lands and no rejection escapes", async () => {
  useStorage({ readFails: true });
  mockFetch(() => Response.json(PRICES));
  const r = await render();
  await r.settle();
  await r.unmount();

  // An escaped rejection is not asserted here: Playwright's worker fails the
  // test on it before any assertion below reports, which is how a run on the
  // parent fails. Soft, so a run that gets this far reports every difference.
  expect.soft(fetches).toBe(1);
  expect.soft(r.price()).toEqual({ kaspaPrice: 0.12, lastDayKaspaPrice: 0.1 });
  expect.soft(b.captured).toEqual([]);
  expect.soft(b.crumbs).toContainEqual(
    expect.objectContaining({
      category: "storage",
      level: "warning",
      message: expect.stringContaining("read"),
      data: { name: "Error", message: READ_FAIL.message },
    }),
  );
});
