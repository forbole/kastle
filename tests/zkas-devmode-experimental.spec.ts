import { chromium, expect, test, type Page } from "@playwright/test";
import { build, stop } from "esbuild";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

// DevMode's Experimental toggle under the real SettingsProvider,
// useStorageState and settings lock. Only the WXT `storage` global (an
// in-memory store with WXT's fallback/watch semantics), the header, the network
// switch and the consent sheet (see zkas-network-consent.spec.ts) are stubbed.
const mocks: Record<string, string> = {
  "@/components/GeneralHeader":
    "export default function Header({title}){return <h1>{title}</h1>;}",
  "@/hooks/useSwitchNetwork": `
    export default function useSwitchNetwork() {
      return {switchZKasNetwork: async () => {
        window.__switches = (window.__switches ?? 0) + 1;
        if (window.__switchFailure) throw new Error(window.__switchFailure);
      }};
    }`,
  "@/components/zkas/ZKasDaemonConsent": `
    export default function ZKasDaemonConsent({onCancel, onDone}) {
      return <div role="dialog" aria-label="Consent">
        <button onClick={onCancel}>Cancel</button>
        <button onClick={onDone}>Finish</button></div>;
    }`,
  "@/components/Toast":
    "export default {error: (message) => (window.__toasts ??= []).push(message)};",
};

const entry = `
  import * as React from 'react';
  import {createRoot} from 'react-dom/client';
  import {createMemoryRouter, RouterProvider} from 'react-router-dom';
  import {SettingsProvider} from '@/contexts/SettingsContext';
  import DevMode from '@/components/screens/DevMode';
  // WXT auto-imports these in the extension build.
  Object.assign(window, {useCallback: React.useCallback, useContext: React.useContext});
  const router = createMemoryRouter([
    {path: '/dev-mode', element: <DevMode/>},
    {path: '/zkas/settings', element: <p>ZKas settings</p>},
    {path: '/dashboard', element: <p>Dashboard</p>},
  ], {initialEntries: ['/dev-mode']});
  createRoot(document.getElementById('root')).render(
    <SettingsProvider><RouterProvider router={router}/></SettingsProvider>,
  );
`;

async function bundle() {
  const root = process.cwd();
  const result = await build({
    stdin: { contents: entry, resolveDir: root, loader: "tsx" },
    bundle: true,
    platform: "browser",
    format: "iife",
    jsx: "automatic",
    write: false,
    define: { "import.meta.env.DEV": "false" },
    loader: { ".png": "dataurl", ".svg": "dataurl" },
    plugins: [
      {
        name: "screen-boundaries",
        setup(plugin) {
          plugin.onResolve({ filter: /^@\// }, (args) => {
            const key = args.path.replace(/\.(tsx?|jsx?)$/, "");
            if (key in mocks) return { path: key, namespace: "screen-mock" };
            const rel = args.path.slice(2);
            const found = [rel, `${rel}.ts`, `${rel}.tsx`].find((candidate) =>
              existsSync(resolve(root, candidate)),
            );
            return found ? { path: resolve(root, found) } : undefined;
          });
          plugin.onLoad({ filter: /.*/, namespace: "screen-mock" }, (args) => ({
            contents: mocks[args.path],
            loader: "tsx",
            resolveDir: root,
          }));
        },
      },
    ],
  });
  stop();
  return result.outputFiles[0].text;
}

let script = "";
test.beforeAll(async () => {
  test.setTimeout(120_000);
  script = await bundle();
});

type Store = Record<string, unknown>;

async function openDevMode(page: Page, initial: Store) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript((seed: Store) => {
    const store = new Map<string, unknown>(Object.entries(seed));
    const watchers = new Map<string, Set<(v: unknown) => void>>();
    const self = window as unknown as {
      __store: () => Store;
      __poke: (key: string, value: unknown) => void;
      __rejections: string[];
      storage: unknown;
    };
    self.__rejections = [];
    window.addEventListener("unhandledrejection", (event) =>
      self.__rejections.push(String(event.reason?.message ?? event.reason)),
    );
    self.__store = () => Object.fromEntries(store);
    // Another window's write the provider has not seen: no watcher fires.
    self.__poke = (key, value) => store.set(key, value);
    // WXT semantics: a missing key reads as `fallback ?? null` and is NOT
    // written; watchers fire on every set.
    self.storage = {
      getItem: async (key: string, opts?: { fallback?: unknown }) =>
        store.has(key) ? store.get(key) : (opts?.fallback ?? null),
      setItem: async (key: string, value: unknown) => {
        store.set(key, value);
        for (const cb of watchers.get(key) ?? []) cb(value);
      },
      watch: (key: string, cb: (v: unknown) => void) => {
        if (!watchers.has(key)) watchers.set(key, new Set());
        watchers.get(key)!.add(cb);
        return () => watchers.get(key)!.delete(cb);
      },
    };
  }, initial);
  await page.route("**/*", async (route) => {
    if (new URL(route.request().url()).pathname === "/app.js")
      await route.fulfill({ contentType: "text/javascript", body: script });
    else
      await route.fulfill({
        contentType: "text/html",
        body: '<div id="root"></div><script src="/app.js"></script>',
      });
  });
  // https: navigator.locks needs a secure context.
  await page.goto("https://devmode.invalid/");
  const toggle = page.getByRole("checkbox");
  await expect(toggle).toBeEnabled();
  await expect(toggle).not.toBeChecked();
  // The ZKas card shows before opting in, with its button off.
  await expect(
    page.getByText("A shielded network. Payments use real funds."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Set up ZKas" }),
  ).toBeDisabled();
  return { errors, toggle };
}

const read = (page: Page) =>
  page.evaluate(() => {
    const self = window as unknown as {
      __store: () => Store;
      __rejections: string[];
    };
    return { store: self.__store(), rejections: self.__rejections };
  });

test("a fresh install (no stored settings) can enable Experimental features", async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.KASTLE_TEST_CHROMIUM_EXECUTABLE,
  });
  try {
    const page = await browser.newPage();
    const { errors, toggle } = await openDevMode(page, {});
    expect((await read(page)).store).toEqual({});

    // Controlled input: it shows checked, and the ZKas button enables, once the
    // write lands. The screen stays put.
    await toggle.click();
    await expect(toggle).toBeChecked();
    await expect(
      page.getByRole("button", { name: "Set up ZKas" }),
    ).toBeEnabled();
    await expect(page.getByText("ZKas settings")).toHaveCount(0);

    const { store, rejections } = await read(page);
    // The complete initial settings were written, not a partial object.
    expect(store["local:settings"]).toMatchObject({
      networkId: "mainnet",
      currency: "USD",
      lockTimeout: 5,
      hideBalances: true,
      preview: true,
      activeChain: "kaspa",
      isLegacyEvmAddressEnabled: false,
    });
    expect(store["local:zkas-experimental-enabled"]).toBe(true);
    expect(rejections).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("stored settings still win over a stale loaded snapshot", async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.KASTLE_TEST_CHROMIUM_EXECUTABLE,
  });
  try {
    const page = await browser.newPage();
    const stored = {
      networkId: "mainnet",
      currency: "EUR",
      lockTimeout: 30,
      walletConnections: undefined,
      hideBalances: false,
      preview: false,
      activeChain: "kaspa",
    };
    const { errors, toggle } = await openDevMode(page, {
      "local:settings": stored,
    });

    // The provider loaded `stored`; a later write it never saw lands next,
    // so its in-memory snapshot is stale when the toggle is clicked.
    const later = {
      ...stored,
      currency: "GBP",
      lockTimeout: 99,
      activeChain: "zkas",
    };
    await page.evaluate(
      (value) =>
        (
          window as unknown as { __poke: (k: string, v: unknown) => void }
        ).__poke("local:settings", value),
      later,
    );

    // Controlled input: it shows checked, and the ZKas button enables, once the
    // write lands. The screen stays put.
    await toggle.click();
    await expect(toggle).toBeChecked();
    await expect(
      page.getByRole("button", { name: "Set up ZKas" }),
    ).toBeEnabled();
    await expect(page.getByText("ZKas settings")).toHaveCount(0);

    const { store, rejections } = await read(page);
    expect(store["local:settings"]).toEqual({
      ...later,
      preview: true,
      activeChain: "kaspa",
    });
    expect(store["local:zkas-experimental-enabled"]).toBe(true);
    expect(rejections).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

const setUp = (page: Page) => page.getByRole("button", { name: "Set up ZKas" });
const probe = (page: Page) =>
  page.evaluate(() => {
    const self = window as unknown as {
      __switches?: number;
      __toasts?: string[];
    };
    return { switches: self.__switches ?? 0, toasts: self.__toasts ?? [] };
  });

test("Set up ZKas with no daemon opens the consent sheet; Cancel stays, finishing goes to the dashboard", async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.KASTLE_TEST_CHROMIUM_EXECUTABLE,
  });
  try {
    const page = await browser.newPage();
    const { errors, toggle } = await openDevMode(page, {});
    const consent = page.getByRole("dialog", { name: "Consent" });
    await toggle.click();
    await expect(consent).toHaveCount(0);

    await setUp(page).click();
    await expect(consent).toBeVisible();
    await consent.getByRole("button", { name: "Cancel" }).click();
    await expect(consent).toHaveCount(0);
    await expect(setUp(page)).toBeEnabled();

    await setUp(page).click();
    await consent.getByRole("button", { name: "Finish" }).click();
    await expect(page.getByText("Dashboard")).toBeVisible();
    // The sheet does the switch itself.
    expect(await probe(page)).toEqual({ switches: 0, toasts: [] });
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("Set up ZKas with a daemon already set switches with no sheet; a failed switch stays and says why", async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.KASTLE_TEST_CHROMIUM_EXECUTABLE,
  });
  try {
    const page = await browser.newPage();
    const { errors, toggle } = await openDevMode(page, {
      "local:settings": {
        networkId: "mainnet",
        currency: "USD",
        lockTimeout: 5,
        preview: false,
        activeChain: "kaspa",
        zkasDaemonUrls: { mainnet: "https://daemon.example" },
      },
    });
    await toggle.click();
    await page.evaluate(() => {
      (window as unknown as { __switchFailure?: string }).__switchFailure =
        "Switch failed";
    });
    await setUp(page).click();
    await expect
      .poll(async () => (await probe(page)).toasts)
      .toEqual(["Switch failed"]);
    await expect(setUp(page)).toBeEnabled();

    await page.evaluate(() => {
      delete (window as unknown as { __switchFailure?: string })
        .__switchFailure;
    });
    await setUp(page).click();
    await expect(page.getByText("Dashboard")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect((await probe(page)).switches).toBe(2);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});
