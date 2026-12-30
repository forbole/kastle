import { chromium, expect, test, type Page } from "@playwright/test";
import { build, stop } from "esbuild";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

// DevMode's Experimental toggle under the real SettingsProvider,
// useStorageState and settings lock. Only the WXT `storage` global (an
// in-memory store with WXT's fallback/watch semantics), the header, the bottom
// sheet, the network switch and the consent sheet are stubbed
// (see zkas-network-consent.spec.ts for the real consent).
const mocks: Record<string, string> = {
  "@/components/swap-bridge/ui": `
    export function BottomSheet({title, open, onClose, children}) {
      return open ? <div role="dialog" aria-label={title}>
        <button onClick={onClose}>Dismiss</button>{children}</div> : null;
    }`,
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
    export default function ZKasDaemonConsent({onAccept, onCancel, onDone}) {
      return <div role="dialog" aria-label="Consent">
        <button onClick={onAccept}>Accept</button>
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

const zkasToggle = (page: Page) =>
  page.getByRole("checkbox", { name: "ZKas Mainnet" });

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
  const toggle = page.getByRole("checkbox", { name: "Experimental features" });
  await expect(toggle).toBeEnabled();
  await expect(toggle).not.toBeChecked();
  // ZKas shows before opting in, off and locked.
  await expect(zkasToggle(page)).toBeDisabled();
  await expect(zkasToggle(page)).not.toBeChecked();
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

    // Controlled input: it shows checked once the write lands. ZKas unlocks but
    // stays off, and the screen stays put.
    await toggle.click();
    await expect(toggle).toBeChecked();
    await expect(zkasToggle(page)).toBeEnabled();
    await expect(zkasToggle(page)).not.toBeChecked();
    await expect(page.getByRole("dialog")).toHaveCount(0);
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
    expect(store["local:zkas-experimental-enabled"]).toBe(false);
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

    // Controlled input: it shows checked once the write lands. ZKas unlocks but
    // stays off, and the screen stays put.
    await toggle.click();
    await expect(toggle).toBeChecked();
    await expect(zkasToggle(page)).toBeEnabled();
    await expect(zkasToggle(page)).not.toBeChecked();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText("ZKas settings")).toHaveCount(0);

    const { store, rejections } = await read(page);
    expect(store["local:settings"]).toEqual({
      ...later,
      preview: true,
      activeChain: "kaspa",
    });
    expect(store["local:zkas-experimental-enabled"]).toBe(false);
    expect(rejections).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

const prompt = (page: Page) => page.getByRole("dialog", { name: "Try ZKas" });
const switchNow = (page: Page) =>
  prompt(page).getByRole("button", { name: "Switch now" });
const probe = (page: Page) =>
  page.evaluate(() => {
    const self = window as unknown as {
      __switches?: number;
      __toasts?: string[];
    };
    return { switches: self.__switches ?? 0, toasts: self.__toasts ?? [] };
  });

test("turning ZKas on asks to switch and leaves the network alone; backing out or either toggle turns it off", async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.KASTLE_TEST_CHROMIUM_EXECUTABLE,
  });
  try {
    const page = await browser.newPage();
    const { errors, toggle } = await openDevMode(page, {});
    await toggle.click();
    await zkasToggle(page).click();
    await expect(prompt(page)).toBeVisible();
    // Asking saves nothing: ZKas stays off and the wallet stays on Kaspa.
    await expect(zkasToggle(page)).not.toBeChecked();
    let { store } = await read(page);
    expect(store["local:zkas-experimental-enabled"]).toBe(false);
    expect(store["local:settings"]).toMatchObject({
      preview: true,
      activeChain: "kaspa",
    });

    // Cancel, or closing the sheet, leaves it off.
    for (const name of ["Cancel", "Dismiss"]) {
      if (name === "Dismiss") await zkasToggle(page).click();
      await prompt(page).getByRole("button", { name }).click();
      await expect(prompt(page)).toHaveCount(0);
      await expect(zkasToggle(page)).not.toBeChecked();
      await expect(toggle).toBeChecked();
    }
    ({ store } = await read(page));
    expect(store["local:zkas-experimental-enabled"]).toBe(false);
    expect(await probe(page)).toEqual({ switches: 0, toasts: [] });

    // ZKas off alone keeps Experimental features on, and leaves ZKas Mainnet.
    await page.evaluate(() =>
      (
        window as unknown as {
          storage: { setItem: (k: string, v: unknown) => Promise<void> };
        }
      ).storage.setItem("local:zkas-experimental-enabled", true),
    );
    await expect(zkasToggle(page)).toBeChecked();
    await page.evaluate(
      (value) =>
        (
          window as unknown as { __poke: (k: string, v: unknown) => void }
        ).__poke("local:settings", value),
      { ...(store["local:settings"] as Store), activeChain: "zkas" },
    );
    await zkasToggle(page).click();
    await expect(zkasToggle(page)).not.toBeChecked();
    await expect(toggle).toBeChecked();
    await expect(prompt(page)).toHaveCount(0);
    ({ store } = await read(page));
    expect(store["local:zkas-experimental-enabled"]).toBe(false);
    expect(store["local:settings"]).toMatchObject({
      preview: true,
      activeChain: "kaspa",
    });

    // Experimental features off turns ZKas off and locks it.
    await page.evaluate(() =>
      (
        window as unknown as {
          storage: { setItem: (k: string, v: unknown) => Promise<void> };
        }
      ).storage.setItem("local:zkas-experimental-enabled", true),
    );
    await expect(zkasToggle(page)).toBeChecked();
    await toggle.click();
    await expect(toggle).not.toBeChecked();
    await expect(zkasToggle(page)).not.toBeChecked();
    await expect(zkasToggle(page)).toBeDisabled();
    ({ store } = await read(page));
    expect(store["local:zkas-experimental-enabled"]).toBe(false);
    expect(store["local:settings"]).toMatchObject({ preview: false });
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("Experimental features already on with no ZKas choice stored shows ZKas on only with a daemon set", async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.KASTLE_TEST_CHROMIUM_EXECUTABLE,
  });
  try {
    const stored = {
      networkId: "mainnet",
      currency: "USD",
      lockTimeout: 5,
      preview: false,
      activeChain: "kaspa",
    };
    for (const daemon of [undefined, { mainnet: "https://daemon.example" }]) {
      const page = await browser.newPage();
      const { errors, toggle } = await openDevMode(page, {
        "local:settings": stored,
      });
      // As an older version left it: Experimental on, no ZKas choice.
      await page.evaluate(
        (value) =>
          (
            window as unknown as {
              storage: { setItem: (k: string, v: unknown) => Promise<void> };
            }
          ).storage.setItem("local:settings", value),
        { ...stored, preview: true, zkasDaemonUrls: daemon },
      );
      await expect(toggle).toBeChecked();
      if (daemon) await expect(zkasToggle(page)).toBeChecked();
      else await expect(zkasToggle(page)).not.toBeChecked();
      expect(errors).toEqual([]);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});

test("Switch now with no daemon opens the consent sheet; Cancel turns ZKas off, finishing goes to the dashboard", async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.KASTLE_TEST_CHROMIUM_EXECUTABLE,
  });
  try {
    const page = await browser.newPage();
    const { errors, toggle } = await openDevMode(page, {});
    const consent = page.getByRole("dialog", { name: "Consent" });
    await toggle.click();
    await zkasToggle(page).click();
    await switchNow(page).click();
    await expect(consent).toBeVisible();
    await expect(prompt(page)).toHaveCount(0);
    // On only once the terms are accepted; Cancel after that turns it off.
    await expect(zkasToggle(page)).not.toBeChecked();
    await consent.getByRole("button", { name: "Accept" }).click();
    await expect(zkasToggle(page)).toBeChecked();
    await consent.getByRole("button", { name: "Cancel" }).click();
    await expect(consent).toHaveCount(0);
    await expect(zkasToggle(page)).not.toBeChecked();

    await zkasToggle(page).click();
    await switchNow(page).click();
    await consent.getByRole("button", { name: "Finish" }).click();
    await expect(page.getByText("Dashboard")).toBeVisible();
    // The sheet does the switch itself.
    expect(await probe(page)).toEqual({ switches: 0, toasts: [] });
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("Switch now with a daemon already set switches with no consent; a failed switch stays and says so", async () => {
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
    await zkasToggle(page).click();
    await page.evaluate(() => {
      (window as unknown as { __switchFailure?: string }).__switchFailure =
        "Switch failed";
    });
    await switchNow(page).click();
    await expect
      .poll(async () => (await probe(page)).toasts)
      .toEqual(["Network switch not finished. Please try again."]);
    await expect(switchNow(page)).toBeEnabled();

    await page.evaluate(() => {
      delete (window as unknown as { __switchFailure?: string })
        .__switchFailure;
    });
    await switchNow(page).click();
    await expect(page.getByText("Dashboard")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect((await probe(page)).switches).toBe(2);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});
