import { chromium, expect, test, type Page } from "@playwright/test";
import { build, stop } from "esbuild";
import postcss from "postcss";
import tailwindcss from "tailwindcss";
import { existsSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";

// Picking ZKas Mainnet in Settings with no daemon configured opens the ZKas
// terms sheet. The real Settings screen, sheet, setup hook, SettingsProvider,
// useSwitchNetwork and useStorageState run over an in-memory WXT `storage`;
// only the popup client (the background boundary), browser.permissions, the
// wallet manager, toasts and Settings' unrelated rows are stubbed.
const mocks: Record<string, string> = {
  "@/lib/zkas/popup-client": `
    export const getSelectedZKasAddress = async () => {
      window.__calls.push('selected');
      return window.__account;
    };
    export const getZKasDaemonBirthday = async (url, network) => {
      window.__calls.push('birthday:' + url + ':' + network);
      // The test resolves __hold to let a held connect go on.
      if (window.__hold) await window.__hold;
      // Another window picks a different account while this one connects.
      if (window.__moveSelection) window.__moveSelection();
      // A one-off failure with the given message.
      if (window.__birthdayError) {
        const message = window.__birthdayError;
        window.__birthdayError = '';
        throw new Error(message);
      }
      if (window.__birthdayFailures > 0) {
        window.__birthdayFailures -= 1;
        throw new Error('ZKas daemon returned HTTP 503');
      }
      return 0;
    };
    export const registerSelectedZKasWallet = async (account, daemon, birthday, index) => {
      window.__calls.push(['register', account, daemon, birthday, index]);
      if (window.__registerFailure)
        throw Object.assign(new Error('Too many requests'), window.__registerFailure);
    };`,
  "@/hooks/wallet/useWalletManager": `
    export default function useWalletManager() {
      return {
        account: { name: 'Account 1', address: 'kaspa:qaccount' },
        walletSettings: window.__walletSettings,
        isWalletSettingsLoading: false,
        refreshKaspaAddresses: async (network) => {
          window.__calls.push('refresh:' + network);
          if (window.__refreshFailure) throw new Error(window.__refreshFailure);
        },
      };
    }`,
  "@/components/Toast": `export default {
    success(m) { window.__toasts.push('success:' + m); },
    error(m) { window.__toasts.push('error:' + m); },
    info(m) { window.__toasts.push('info:' + m); },
  };`,
  // The real WalletDashboard (it resumes an interrupted setup) over a stub
  // dashboard that only says which network it shows.
  "@/components/screens/Dashboard": `
    import {Link} from 'react-router-dom';
    export default function Dashboard({zkas}) {
      return <div><p>Dashboard</p><p>{zkas ? 'Showing ZKas' : 'Showing Kaspa'}</p>
        <Link to="/settings">Open settings</Link></div>;
    }`,
  "@/components/side-menu/SideMenu":
    "export function SideMenu() { return null; }",
  "@/components/screens/zkas/DaemonBearerPairing":
    "export default function DaemonBearerPairing() { return null; }",
  "@/contexts/PostHogWrapperProvider":
    "import {createContext} from 'react'; export const PostHogWrapperContext = createContext({});",
  "@/components/settings/CurrencySelection":
    "export default function CurrencySelection() { return null; }",
  "@/hooks/useKasFeeEstimate":
    "export const useCachedUtxoEntryCount = () => undefined;",
  "@/lib/consolidate": "export const openOptimizeFundsPage = () => {};",
};

const entry = `
  import * as React from 'react';
  import {createRoot} from 'react-dom/client';
  import {createMemoryRouter, Link, RouterProvider} from 'react-router-dom';
  import {SettingsProvider} from '@/contexts/SettingsContext';
  import Settings from '@/components/screens/Settings';
  import WalletDashboard from '@/components/screens/WalletDashboard';
  import ZKasSettings from '@/components/screens/zkas/ZKasSettings';
  import {TermsGate} from '@/components/swap-bridge/ui';
  // WXT auto-imports these in the extension build.
  Object.assign(window, {useCallback: React.useCallback, useContext: React.useContext, useRef: React.useRef});
  const router = createMemoryRouter([
    {path: '/settings', element: <Settings/>},
    {path: '/dashboard', element: <WalletDashboard/>},
    {path: '/zkas/settings', element: <p>ZKas daemon page</p>},
    {path: '/zkas/settings-real', element: <ZKasSettings/>},
    {path: '/bridge', element: <div><p>Bridge screen</p><TermsGate kind="Bridge"/></div>},
  ], {initialEntries: [new URLSearchParams(location.search).get('route') ?? '/settings']});
  createRoot(document.getElementById('root')).render(
    <SettingsProvider><RouterProvider router={router}/></SettingsProvider>,
  );
`;

const stripExt = (path: string) => path.replace(/\.(tsx?|jsx?)$/, "");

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
        name: "consent-boundaries",
        setup(plugin) {
          // Stylesheets are not under test.
          plugin.onResolve({ filter: /\.css$/ }, () => ({
            path: "css",
            namespace: "consent-css",
          }));
          plugin.onLoad({ filter: /.*/, namespace: "consent-css" }, () => ({
            contents: "",
            loader: "js",
          }));
          // A relative import of a stubbed module is stubbed too.
          plugin.onResolve({ filter: /^\.\.?\// }, (args) => {
            if (!args.importer || args.importer.startsWith("consent-mock"))
              return undefined;
            const key = stripExt(
              `@/${relative(root, resolve(dirname(args.importer), args.path))}`,
            );
            return key in mocks
              ? { path: key, namespace: "consent-mock" }
              : undefined;
          });
          plugin.onResolve({ filter: /^@\// }, (args) => {
            const key = stripExt(args.path);
            if (key in mocks) return { path: key, namespace: "consent-mock" };
            const rel = args.path.slice(2);
            const found = [rel, `${rel}.ts`, `${rel}.tsx`].find((candidate) =>
              existsSync(resolve(root, candidate)),
            );
            return found ? { path: resolve(root, found) } : undefined;
          });
          plugin.onLoad(
            { filter: /.*/, namespace: "consent-mock" },
            (args) => ({
              contents: mocks[args.path],
              loader: "tsx",
              resolveDir: root,
            }),
          );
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
type Account = {
  walletId: string;
  accountIndex: number;
  address: string;
  network: string;
} | null;

const HOSTED_DAEMON = "https://wallet.zkas.info/daemon";
const HOSTED_INDEX = "https://matjam.mooncake.space";
const ACCOUNT: Account = {
  walletId: "w1",
  accountIndex: 0,
  address: "zkas:qaccount",
  network: "mainnet",
};
const SETTINGS = {
  networkId: "mainnet",
  currency: "USD",
  lockTimeout: 5,
  hideBalances: false,
  preview: true,
  activeChain: "kaspa",
};
const WALLET_SETTINGS = {
  wallets: [{ id: "w1", type: "mnemonic", accounts: [{ index: 0 }] }],
  selectedWalletId: "w1",
  selectedAccountIndex: 0,
};

const TERMS = [
  "What the service can seeThis wallet’s balance and history.",
  "Can the service spend your money?No. The key that pays (your spending key) never leaves Kastle.",
  "How long the viewing key is keptUntil you remove the wallet from Kastle. Removing it deletes the viewing key from wallet.zkas.info.",
  "Service logsKept for 5 days. No IP address, wallet address, amount or memo in them.",
];

async function open(
  page: Page,
  {
    settings = SETTINGS as Store,
    account = ACCOUNT,
    permits = [] as boolean[],
    birthdayFailures = 0,
    registerFailure = null as Store | null,
    refreshFailure = "",
    route = "/settings",
    styles = "",
    // The whole store, e.g. a closed popup's, instead of the defaults.
    store = null as Store | null,
    // The prompt closes the popup (Chrome): the request never answers.
    hangPermission = false,
    // What permissions.contains answers on reopen.
    granted = false,
  } = {},
) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(
    (seed) => {
      const store = new Map<string, unknown>(Object.entries(seed.store));
      const watchers = new Map<string, Set<(v: unknown) => void>>();
      const permits = [...seed.permits];
      const self = window as unknown as {
        __writes: number;
        __pendingWrites: number;
        __contains: unknown[];
        __permissions: unknown[];
      };
      Object.assign(window, {
        __calls: [] as unknown[],
        __toasts: [] as string[],
        __permissions: [] as unknown[],
        __contains: [] as unknown[],
        // Writes of everything but the pending-setup record, counted apart.
        __writes: 0,
        __pendingWrites: 0,
        __account: seed.account,
        __birthdayFailures: seed.birthdayFailures,
        __registerFailure: seed.registerFailure,
        __refreshFailure: seed.refreshFailure,
        __walletSettings: seed.store["local:wallet-settings"],
        __store: () => Object.fromEntries(store),
        // A write from elsewhere: not counted, no watcher fires.
        __setRaw: (key: string, value: unknown) => store.set(key, value),
        __permit: (answer: boolean) => permits.push(answer),
        storage: {
          getItem: async (key: string, opts?: { fallback?: unknown }) =>
            store.has(key) ? store.get(key) : (opts?.fallback ?? null),
          setItem: async (key: string, value: unknown) => {
            if (key === "local:zkas-pending-connect") self.__pendingWrites += 1;
            else self.__writes += 1;
            store.set(key, value);
            for (const cb of watchers.get(key) ?? []) cb(value);
          },
          removeItem: async (key: string) => {
            store.delete(key);
            for (const cb of watchers.get(key) ?? []) cb(null);
          },
          watch: (key: string, cb: (v: unknown) => void) => {
            if (!watchers.has(key)) watchers.set(key, new Set());
            watchers.get(key)!.add(cb);
            return () => watchers.get(key)!.delete(cb);
          },
        },
        browser: {
          permissions: {
            request: ({ origins }: { origins: string[] }) => {
              self.__permissions.push(origins);
              if (seed.hangPermission) return new Promise(() => {});
              return Promise.resolve(permits.length ? permits.shift() : true);
            },
            contains: async ({ origins }: { origins: string[] }) => {
              self.__contains.push(origins);
              return seed.granted;
            },
          },
          // ZKas settings' history-access list.
          runtime: {
            sendMessage: async () => ({
              account: { walletId: "w1", accountIndex: 0, address0: "zkas:q" },
              records: [],
            }),
          },
        },
      });
    },
    {
      store:
        store ??
        ({
          "local:settings": settings,
          "local:zkas-experimental-enabled": true,
          "local:wallet-settings": WALLET_SETTINGS,
        } as Store),
      account,
      permits,
      birthdayFailures,
      registerFailure,
      refreshFailure,
      hangPermission,
      granted,
    },
  );
  await page.route("**/*", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/app.js")
      await route.fulfill({ contentType: "text/javascript", body: script });
    else if (path === "/app.css")
      await route.fulfill({ contentType: "text/css", body: styles });
    else
      await route.fulfill({
        contentType: "text/html",
        body: `${styles ? '<link rel="stylesheet" href="/app.css">' : ""}<div id="root"></div><script src="/app.js"></script>`,
      });
  });
  // https: navigator.locks needs a secure context.
  await page.goto(`https://consent.invalid/?route=${route}`);
  return errors;
}

const state = (page: Page) =>
  page.evaluate(() => {
    const self = window as unknown as {
      __store: () => Store;
      __calls: unknown[];
      __toasts: string[];
      __permissions: unknown[];
      __contains: unknown[];
      __writes: number;
      __pendingWrites: number;
    };
    return {
      store: self.__store(),
      calls: self.__calls,
      toasts: self.__toasts,
      permissions: self.__permissions,
      contains: self.__contains,
      writes: self.__writes,
      pendingWrites: self.__pendingWrites,
    };
  });

const storedSettings = async (page: Page) =>
  (await state(page)).store["local:settings"] as Store;

// The network sheet's rows; the exact name tells Mainnet from ZKas Mainnet.
async function pickNetwork(page: Page, name: string) {
  await page.getByText("Network", { exact: true }).click();
  await page
    .locator("div.cursor-pointer.rounded-lg")
    .filter({ hasText: new RegExp(`^${name}$`) })
    .click();
}

const ZKAS = "ZKas Mainnet · Experimental";
const PENDING = "local:zkas-pending-connect";
const sheet = (page: Page) =>
  page.getByRole("dialog", {
    name: /^(ZKas Terms & Conditions|Allow Kastle to connect)$/,
  });
const agree = (page: Page) =>
  page.getByRole("checkbox", { name: "Agree to the ZKas terms" });
const confirmButton = (page: Page) =>
  sheet(page).getByRole("button", { name: "Continue" });
// Tick the box and Continue to step 2, where the next Continue connects.
async function toStep2(page: Page) {
  await agree(page).click();
  await confirmButton(page).click();
  await expect(
    sheet(page).getByRole("heading", { name: "Allow Kastle to connect" }),
  ).toBeVisible();
}

async function launch() {
  return chromium.launch({
    headless: true,
    executablePath: process.env.KASTLE_TEST_CHROMIUM_EXECUTABLE,
  });
}

test("picking ZKas with no daemon opens the terms sheet and changes nothing", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = await open(page);
    await expect(
      page.getByRole("button", { name: "Network Mainnet" }),
    ).toBeVisible();
    const before = await state(page);
    await pickNetwork(page, ZKAS);

    await expect(sheet(page)).toBeVisible();
    await expect(
      sheet(page).getByRole("heading", { name: "ZKas Terms & Conditions" }),
    ).toBeVisible();
    await expect(
      sheet(page)
        .getByRole("list", { name: "Hosted service terms" })
        .getByRole("listitem"),
    ).toHaveText(TERMS);
    await expect(sheet(page)).toContainText(
      "Kastle shares each ZKas wallet’s viewing key with wallet.zkas.info.",
    );
    await expect(
      sheet(page).getByRole("button", { name: "Use my own service" }),
    ).toBeVisible();
    await expect(sheet(page)).not.toContainText("Your browser will ask");
    await expect(sheet(page)).toContainText(
      "I have read and agree to these terms.",
    );
    // No link: there is no ZKas terms page.
    await expect(sheet(page).getByRole("link")).toHaveCount(0);
    await expect(confirmButton(page)).toBeDisabled();
    // Nothing was written or requested by opening it.
    const after = await state(page);
    expect(after.writes).toBe(before.writes);
    expect(after.store).toEqual(before.store);
    expect(after.permissions).toEqual([]);
    expect(after.calls).toEqual([]);
    await expect(page.getByText("ZKas daemon page")).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("Cancel and Escape close the sheet without saving; ZKas asks again", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = await open(page);
    await expect(
      page.getByRole("button", { name: "Network Mainnet" }),
    ).toBeVisible();
    const before = await state(page);

    await pickNetwork(page, ZKAS);
    await agree(page).click();
    await sheet(page).getByRole("button", { name: "Cancel" }).click();
    await expect(sheet(page)).toHaveCount(0);

    await pickNetwork(page, ZKAS);
    await expect(sheet(page)).toBeVisible();
    // A fresh sheet starts unchecked.
    await expect(agree(page)).toHaveAttribute("aria-checked", "false");
    await expect(confirmButton(page)).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);

    // Clicking above the sheet is Cancel, on step 2 as well.
    await pickNetwork(page, ZKAS);
    await toStep2(page);
    await page.mouse.click(10, 5);
    await expect(sheet(page)).toHaveCount(0);

    await pickNetwork(page, ZKAS);
    await expect(sheet(page)).toBeVisible();

    const after = await state(page);
    expect(after.store).toEqual(before.store);
    expect(after.writes).toBe(before.writes);
    expect(after.permissions).toEqual([]);
    expect(after.calls).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("step 2 says what the browser will ask; Back keeps the box ticked and asks for nothing", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = await open(page);
    await pickNetwork(page, ZKAS);
    await toStep2(page);

    await expect(sheet(page)).toContainText(
      "Your browser will ask to let Kastle connect to these two sites.",
    );
    await expect(
      sheet(page)
        .getByRole("list", { name: "Sites Kastle will reach" })
        .getByRole("listitem"),
    ).toHaveText([
      "wallet.zkas.infoShows your balance and past transactions, prepares payments",
      "matjam.mooncake.spaceUsed for message history access",
    ]);
    await expect(sheet(page)).toContainText(
      "Choose Allow in the browser window.",
    );
    await expect(sheet(page)).toContainText(
      "If Kastle closes, open it again to finish.",
    );
    await expect(agree(page)).toHaveCount(0);
    await expect(confirmButton(page)).toBeEnabled();

    await sheet(page).getByRole("button", { name: "Back" }).click();
    await expect(agree(page)).toHaveAttribute("aria-checked", "true");
    await expect(confirmButton(page)).toBeEnabled();
    const after = await state(page);
    expect(after.permissions).toEqual([]);
    expect(after.calls).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("a double-click on step 1's Continue stops at step 2 and asks for nothing", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = await open(page);
    await pickNetwork(page, ZKAS);
    await agree(page).click();
    await confirmButton(page).dblclick();
    await expect(
      sheet(page).getByRole("heading", {
        name: "Allow Kastle to connect",
      }),
    ).toBeVisible();
    await expect(confirmButton(page)).toBeEnabled();
    const after = await state(page);
    expect(after.permissions).toEqual([]);
    expect(after.calls).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("Continue on step 2 asks for both hosts, registers, saves the hosted sources and switches; later switches skip the sheet", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = await open(page);
    await pickNetwork(page, ZKAS);
    await toStep2(page);
    await expect(confirmButton(page)).toBeEnabled();
    await confirmButton(page).click();

    await expect(page.getByText("Dashboard")).toBeVisible();
    const { permissions, calls, toasts } = await state(page);
    expect(permissions).toEqual([
      ["https://wallet.zkas.info/*", "https://matjam.mooncake.space/*"],
    ]);
    expect(calls).toEqual([
      "selected",
      `birthday:${HOSTED_DAEMON}:mainnet`,
      ["register", ACCOUNT, HOSTED_DAEMON, 0, HOSTED_INDEX],
    ]);
    expect(toasts).toEqual([]);
    expect(await storedSettings(page)).toEqual({
      ...SETTINGS,
      activeChain: "zkas",
      networkId: "mainnet",
      zkasDaemonUrls: { mainnet: HOSTED_DAEMON },
      zkasHistoryIndexUrls: { mainnet: HOSTED_INDEX },
    });
    // A popup that stayed open (Firefox) finished in place: no record left.
    const done = await state(page);
    expect(done.pendingWrites).toBe(1);
    expect(done.store[PENDING]).toBeUndefined();
    await expect(page.getByText("Showing ZKas")).toBeVisible();

    // Accepted is "configured": Mainnet → ZKas now switches directly.
    await page.getByRole("link", { name: "Open settings" }).click();
    await pickNetwork(page, "Mainnet");
    await expect
      .poll(async () => (await storedSettings(page)).activeChain)
      .toBe("kaspa");
    await pickNetwork(page, ZKAS);
    await expect
      .poll(async () => (await storedSettings(page)).activeChain)
      .toBe("zkas");
    await expect(sheet(page)).toHaveCount(0);
    const later = await state(page);
    expect(later.permissions).toHaveLength(1);
    expect(later.calls).toHaveLength(3);
    expect((later.store["local:settings"] as Store).zkasDaemonUrls).toEqual({
      mainnet: HOSTED_DAEMON,
    });
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("a self-hosted daemon already set switches with no sheet and keeps its URL", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const selfHosted = {
      ...SETTINGS,
      zkasDaemonUrls: { mainnet: "https://daemon.example" },
    };
    const errors = await open(page, { settings: selfHosted });
    await pickNetwork(page, ZKAS);
    await expect
      .poll(async () => (await storedSettings(page)).activeChain)
      .toBe("zkas");
    await expect(sheet(page)).toHaveCount(0);
    const { store, permissions, calls } = await state(page);
    expect(store["local:settings"]).toEqual({
      ...selfHosted,
      activeChain: "zkas",
    });
    expect(permissions).toEqual([]);
    expect(calls).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("a denied permission keeps the sheet open, saves nothing, and Continue retries", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = await open(page, { permits: [false] });
    await expect(
      page.getByRole("button", { name: "Network Mainnet" }),
    ).toBeVisible();
    const before = await state(page);
    await pickNetwork(page, ZKAS);
    await toStep2(page);
    await confirmButton(page).click();

    await expect(sheet(page).getByRole("alert")).toHaveText(
      "Kastle needs browser permission to connect. Press Continue to try again.",
    );
    await expect(sheet(page)).toBeVisible();
    const denied = await state(page);
    // The record written before the prompt is gone again.
    expect(denied.store).toEqual(before.store);
    expect(denied.store[PENDING]).toBeUndefined();
    expect(denied.pendingWrites).toBe(1);
    expect(denied.writes).toBe(before.writes);
    expect(denied.calls).toEqual([]);

    await confirmButton(page).click();
    await expect(page.getByText("Dashboard")).toBeVisible();
    const { permissions, store } = await state(page);
    expect(permissions).toHaveLength(2);
    expect(store["local:settings"]).toMatchObject({
      activeChain: "zkas",
      zkasDaemonUrls: { mainnet: HOSTED_DAEMON },
    });
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("a daemon that does not answer keeps the sheet open, saves nothing, and Continue retries", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = await open(page, { birthdayFailures: 1 });
    await expect(
      page.getByRole("button", { name: "Network Mainnet" }),
    ).toBeVisible();
    const before = await state(page);
    await pickNetwork(page, ZKAS);
    await toStep2(page);
    await confirmButton(page).click();

    await expect(sheet(page).getByRole("alert")).toHaveText(
      "ZKas wallet service not connected: ZKas daemon returned HTTP 503. Nothing was saved.",
    );
    const failed = await state(page);
    expect(failed.store).toEqual(before.store);
    expect(failed.writes).toBe(before.writes);
    expect(failed.calls).toEqual([
      "selected",
      `birthday:${HOSTED_DAEMON}:mainnet`,
    ]);

    await confirmButton(page).click();
    await expect(page.getByText("Dashboard")).toBeVisible();
    expect(await storedSettings(page)).toMatchObject({
      activeChain: "zkas",
      zkasDaemonUrls: { mainnet: HOSTED_DAEMON },
      zkasHistoryIndexUrls: { mainnet: HOSTED_INDEX },
    });
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("a rate-limited registration still saves and switches, then says to wait", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = await open(page, {
      registerFailure: { status: 429, retryAfterSeconds: 7 },
    });
    await pickNetwork(page, ZKAS);
    await toStep2(page);
    await confirmButton(page).click();

    await expect(page.getByText("Dashboard")).toBeVisible();
    await expect(sheet(page)).toHaveCount(0);
    const { store, toasts } = await state(page);
    expect(store["local:settings"]).toMatchObject({
      activeChain: "zkas",
      networkId: "mainnet",
      zkasDaemonUrls: { mainnet: HOSTED_DAEMON },
      zkasHistoryIndexUrls: { mainnet: HOSTED_INDEX },
    });
    expect(toasts).toHaveLength(1);
    expect(toasts[0]).toMatch(/^info:ZKas is on; daemon registration pending:/);
    expect(toasts[0]).toContain("6 per minute");
    expect(toasts[0]).toContain("Wait 7 seconds");
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("with no ZKas account (Ledger) Continue skips registration but saves and switches", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = await open(page, { account: null });
    await pickNetwork(page, ZKAS);
    await toStep2(page);
    await confirmButton(page).click();

    await expect(page.getByText("Dashboard")).toBeVisible();
    const { calls, store, toasts } = await state(page);
    expect(calls).toEqual(["selected", `birthday:${HOSTED_DAEMON}:mainnet`]);
    expect(toasts).toEqual([]);
    expect(store["local:settings"]).toMatchObject({
      activeChain: "zkas",
      zkasDaemonUrls: { mainnet: HOSTED_DAEMON },
      zkasHistoryIndexUrls: { mainnet: HOSTED_INDEX },
    });
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

// Waits for React to commit what the last input caused.
const settle = (page: Page) =>
  page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      ),
  );

// Holds the next connect at its birthday call until release() runs.
const holdConnect = (page: Page) =>
  page.evaluate(() => {
    const self = window as unknown as {
      __hold?: Promise<void>;
      __release?: () => void;
    };
    self.__hold = new Promise((release) => {
      self.__release = release;
    });
  });
const releaseConnect = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __release: () => void }).__release(),
  );

// Counts the dialog close events the browser fires (close does not bubble).
const countCloses = (page: Page) =>
  page.evaluate(() => {
    const self = window as unknown as { __closes: number };
    self.__closes = 0;
    document.addEventListener("close", () => (self.__closes += 1), true);
  });
const closes = (page: Page) =>
  page.evaluate(() => (window as unknown as { __closes: number }).__closes);

test("while connecting, Back and Escape do nothing; afterwards they work again", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = await open(page, { birthdayFailures: 1 });
    await expect(
      page.getByRole("button", { name: "Network Mainnet" }),
    ).toBeVisible();
    const before = await state(page);
    await pickNetwork(page, ZKAS);
    await toStep2(page);
    await holdConnect(page);
    await confirmButton(page).click();

    const connecting = sheet(page).getByRole("button", {
      name: "Connecting…",
    });
    await expect(connecting).toBeDisabled();
    const back = sheet(page).getByRole("button", { name: "Back" });
    await expect(back).toBeDisabled();
    await page.keyboard.press("Escape");
    await settle(page);
    await expect(sheet(page)).toBeVisible();
    await expect(connecting).toBeVisible();
    expect((await state(page)).calls).toEqual([
      "selected",
      `birthday:${HOSTED_DAEMON}:mainnet`,
    ]);

    // The held connect now fails: the sheet is live again.
    await releaseConnect(page);
    await expect(sheet(page).getByRole("alert")).toBeVisible();
    await expect(confirmButton(page)).toBeEnabled();
    await expect(back).toBeEnabled();
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    const after = await state(page);
    expect(after.store).toEqual(before.store);
    expect(after.writes).toBe(before.writes);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

// Chromium lets a page prevent Escape's cancel once per user activation, and
// Escape grants none: a second press closes the dialog natively. No
// page.evaluate may run between the presses, since that grants an activation.
async function pressEscapeTwiceWhileConnecting(page: Page) {
  await pickNetwork(page, ZKAS);
  await toStep2(page);
  await holdConnect(page);
  await countCloses(page);
  await confirmButton(page).click();
  const connecting = sheet(page).getByRole("button", { name: "Connecting…" });
  await expect(connecting).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  // The browser did close it; the sheet reopened itself.
  await expect.poll(() => closes(page)).toBeGreaterThan(0);
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page)).toHaveJSProperty("open", true);
  await expect(connecting).toBeDisabled();
  await expect(
    sheet(page).getByRole("button", { name: "Back" }),
  ).toBeDisabled();
}

test("Escape twice while connecting keeps the sheet open; a failed connect shows its alert there", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = await open(page, { birthdayFailures: 1 });
    await expect(
      page.getByRole("button", { name: "Network Mainnet" }),
    ).toBeVisible();
    const before = await state(page);
    await pressEscapeTwiceWhileConnecting(page);

    await releaseConnect(page);
    await expect(sheet(page).getByRole("alert")).toHaveText(
      "ZKas wallet service not connected: ZKas daemon returned HTTP 503. Nothing was saved.",
    );
    await expect(sheet(page).getByRole("alert")).toBeVisible();
    await expect(sheet(page)).toHaveJSProperty("open", true);
    await expect(confirmButton(page)).toBeEnabled();
    expect((await state(page)).store).toEqual(before.store);

    // Not busy: one Escape is Cancel, and ZKas asks again.
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    await pickNetwork(page, ZKAS);
    await expect(sheet(page)).toBeVisible();
    // Any other close while not busy is Cancel as well.
    await sheet(page).evaluate((dialog) =>
      (dialog as HTMLDialogElement).close(),
    );
    await expect(sheet(page)).toHaveCount(0);
    await pickNetwork(page, ZKAS);
    await expect(sheet(page)).toBeVisible();
    // Two Escapes back to back while not busy close it as well.
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    await pickNetwork(page, ZKAS);
    await expect(sheet(page)).toBeVisible();
    const after = await state(page);
    expect(after.store).toEqual(before.store);
    expect(after.writes).toBe(before.writes);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("Escape twice while connecting keeps the sheet open; a successful connect switches and moves on", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = await open(page);
    await expect(
      page.getByRole("button", { name: "Network Mainnet" }),
    ).toBeVisible();
    await pressEscapeTwiceWhileConnecting(page);

    await releaseConnect(page);
    await expect(page.getByText("Dashboard")).toBeVisible();
    await expect(sheet(page)).toHaveCount(0);
    const { store, calls, toasts } = await state(page);
    expect(store["local:settings"]).toEqual({
      ...SETTINGS,
      activeChain: "zkas",
      zkasDaemonUrls: { mainnet: HOSTED_DAEMON },
      zkasHistoryIndexUrls: { mainnet: HOSTED_INDEX },
    });
    expect(calls.at(-1)).toEqual([
      "register",
      ACCOUNT,
      HOSTED_DAEMON,
      0,
      HOSTED_INDEX,
    ]);
    expect(toasts).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("an account change seen inside the lock keeps the sheet open, saves nothing, and Continue retries", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = await open(page);
    await expect(
      page.getByRole("button", { name: "Network Mainnet" }),
    ).toBeVisible();
    const before = await state(page);
    await page.evaluate(() => {
      const self = window as unknown as {
        __moveSelection: (() => void) | null;
        __setRaw: (key: string, value: unknown) => void;
        __walletSettings: Record<string, unknown>;
      };
      self.__moveSelection = () => {
        self.__moveSelection = null;
        self.__setRaw("local:wallet-settings", {
          ...self.__walletSettings,
          selectedAccountIndex: 1,
        });
      };
    });
    await pickNetwork(page, ZKAS);
    await toStep2(page);
    await confirmButton(page).click();

    await expect(sheet(page).getByRole("alert")).toHaveText(
      "ZKas wallet service not connected: Selected ZKas account changed. Review and retry. Nothing was saved.",
    );
    await expect(sheet(page)).toBeVisible();
    const failed = await state(page);
    expect(failed.store["local:settings"]).toEqual(SETTINGS);
    expect(failed.writes).toBe(before.writes);
    expect(failed.calls).toEqual([
      "selected",
      `birthday:${HOSTED_DAEMON}:mainnet`,
    ]);
    expect(failed.toasts).toEqual([]);

    // The other window picks the first account again; Continue retries.
    await page.evaluate(() => {
      const self = window as unknown as {
        __setRaw: (key: string, value: unknown) => void;
        __walletSettings: unknown;
      };
      self.__setRaw("local:wallet-settings", self.__walletSettings);
    });
    await confirmButton(page).click();
    await expect(page.getByText("Dashboard")).toBeVisible();
    const { store, calls } = await state(page);
    expect(store["local:settings"]).toMatchObject({
      activeChain: "zkas",
      zkasDaemonUrls: { mainnet: HOSTED_DAEMON },
      zkasHistoryIndexUrls: { mainnet: HOSTED_INDEX },
    });
    expect(calls.at(-1)).toEqual([
      "register",
      ACCOUNT,
      HOSTED_DAEMON,
      0,
      HOSTED_INDEX,
    ]);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

const TESTNET = { ...SETTINGS, networkId: "testnet-10" };

test("from Testnet, Continue sets up the hosted service, switches to ZKas Mainnet and refreshes the Kaspa addresses for Mainnet", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = await open(page, { settings: TESTNET });
    await expect(
      page.getByRole("button", { name: "Network Testnet T10" }),
    ).toBeVisible();
    await pickNetwork(page, ZKAS);
    await toStep2(page);
    await confirmButton(page).click();

    await expect(page.getByText("Dashboard")).toBeVisible();
    const { permissions, calls, toasts, store } = await state(page);
    expect(permissions).toEqual([
      ["https://wallet.zkas.info/*", "https://matjam.mooncake.space/*"],
    ]);
    // The address refresh waits until the switch is saved and registered.
    expect(calls).toEqual([
      "selected",
      `birthday:${HOSTED_DAEMON}:mainnet`,
      ["register", ACCOUNT, HOSTED_DAEMON, 0, HOSTED_INDEX],
      "refresh:mainnet",
    ]);
    expect(toasts).toEqual([]);
    expect(store["local:settings"]).toEqual({
      ...TESTNET,
      activeChain: "zkas",
      networkId: "mainnet",
      zkasDaemonUrls: { mainnet: HOSTED_DAEMON },
      zkasHistoryIndexUrls: { mainnet: HOSTED_INDEX },
    });
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("a failed Kaspa address refresh after the switch says so and still closes the sheet", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = await open(page, {
      settings: TESTNET,
      refreshFailure: "Couldn't load Kaspa addresses",
    });
    await pickNetwork(page, ZKAS);
    await toStep2(page);
    await confirmButton(page).click();

    await expect(page.getByText("Dashboard")).toBeVisible();
    await expect(sheet(page)).toHaveCount(0);
    const { calls, toasts, store } = await state(page);
    expect(calls.at(-1)).toBe("refresh:mainnet");
    expect(toasts).toEqual(["error:Couldn't load Kaspa addresses"]);
    expect(store["local:settings"]).toMatchObject({
      activeChain: "zkas",
      networkId: "mainnet",
      zkasDaemonUrls: { mainnet: HOSTED_DAEMON },
    });
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

// Chrome closes the popup to show its permission prompt, which ends the
// click that asked. Continue, wait for the pending record, then "close": the
// returned store is what the next popup opens with.
async function confirmThenClose(page: Page, pick = true) {
  if (pick) {
    await pickNetwork(page, ZKAS);
    await toStep2(page);
    await confirmButton(page).click();
  }
  await expect
    .poll(async () => (await state(page)).store[PENDING])
    .toBeTruthy();
  const closing = await state(page);
  expect(closing.permissions).toEqual([
    ["https://wallet.zkas.info/*", "https://matjam.mooncake.space/*"],
  ]);
  // Nothing but the record was written; the daemon was not called yet.
  expect(closing.calls).toEqual([]);
  expect(closing.store["local:settings"]).toEqual(SETTINGS);
  await page.close();
  return closing.store;
}

test("Chrome: Continue, the prompt closes the popup, Allow, reopen: the dashboard finishes ZKas and the sheet never shows again", async () => {
  const browser = await launch();
  try {
    const first = await browser.newPage();
    const firstErrors = await open(first, { hangPermission: true });
    const store = await confirmThenClose(first);
    expect(store[PENDING]).toMatchObject({
      daemonUrl: HOSTED_DAEMON,
      indexUrl: HOSTED_INDEX,
      origins: [
        "https://wallet.zkas.info/*",
        "https://matjam.mooncake.space/*",
      ],
      walletId: "w1",
      accountIndex: 0,
      expectedDaemon: null,
      expectedIndex: null,
      networkId: "mainnet",
    });
    expect(firstErrors).toEqual([]);

    const page = await browser.newPage();
    const errors = await open(page, {
      store,
      route: "/dashboard",
      granted: true,
    });
    await expect(page.getByText("Showing ZKas")).toBeVisible();
    const {
      store: after,
      calls,
      toasts,
      contains,
      permissions,
    } = await state(page);
    expect(contains).toEqual([
      ["https://wallet.zkas.info/*", "https://matjam.mooncake.space/*"],
    ]);
    // Asking again would need a click: it is never requested on reopen.
    expect(permissions).toEqual([]);
    expect(calls).toEqual([
      "selected",
      `birthday:${HOSTED_DAEMON}:mainnet`,
      ["register", ACCOUNT, HOSTED_DAEMON, 0, HOSTED_INDEX],
    ]);
    expect(toasts).toEqual(["info:Finishing ZKas setup…"]);
    expect(after["local:settings"]).toEqual({
      ...SETTINGS,
      activeChain: "zkas",
      zkasDaemonUrls: { mainnet: HOSTED_DAEMON },
      zkasHistoryIndexUrls: { mainnet: HOSTED_INDEX },
    });
    expect(after[PENDING]).toBeUndefined();

    // ZKas is configured: back on Mainnet, ZKas switches with no sheet.
    await page.getByRole("link", { name: "Open settings" }).click();
    await pickNetwork(page, "Mainnet");
    await expect
      .poll(async () => (await storedSettings(page)).activeChain)
      .toBe("kaspa");
    await pickNetwork(page, ZKAS);
    await expect
      .poll(async () => (await storedSettings(page)).activeChain)
      .toBe("zkas");
    await expect(sheet(page)).toHaveCount(0);
    expect((await state(page)).toasts).toEqual(["info:Finishing ZKas setup…"]);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("Chrome: Deny, reopen: one error, nothing saved, and the next ZKas pick shows the sheet once", async () => {
  const browser = await launch();
  try {
    const first = await browser.newPage();
    await open(first, { hangPermission: true });
    const store = await confirmThenClose(first);

    // Reopened on Settings, which resumes too.
    const page = await browser.newPage();
    const errors = await open(page, { store, route: "/settings" });
    await expect
      .poll(async () => (await state(page)).toasts)
      .toEqual([
        "error:ZKas wasn't turned on: Kastle didn't get browser permission. Choose ZKas Mainnet in Settings to try again.",
      ]);
    const denied = await state(page);
    expect(denied.store[PENDING]).toBeUndefined();
    expect(denied.store["local:settings"]).toEqual(SETTINGS);
    expect(denied.writes).toBe(0);
    expect(denied.calls).toEqual([]);
    expect(denied.permissions).toEqual([]);

    await pickNetwork(page, ZKAS);
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page)).toHaveCount(1);
    expect((await state(page)).toasts).toHaveLength(1);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("ZKas settings' Save closing the popup finishes on reopen too", async () => {
  const browser = await launch();
  try {
    const first = await browser.newPage();
    await open(first, { hangPermission: true, route: "/zkas/settings-real" });
    await first
      .getByRole("button", { name: "Share viewing key and connect" })
      .click();
    const store = await confirmThenClose(first, false);

    const page = await browser.newPage();
    const errors = await open(page, {
      store,
      route: "/dashboard",
      granted: true,
    });
    await expect(page.getByText("Showing ZKas")).toBeVisible();
    const { store: after, calls } = await state(page);
    expect(after["local:settings"]).toMatchObject({
      activeChain: "zkas",
      zkasDaemonUrls: { mainnet: HOSTED_DAEMON },
      zkasHistoryIndexUrls: { mainnet: HOSTED_INDEX },
    });
    expect(calls.at(-1)).toEqual([
      "register",
      ACCOUNT,
      HOSTED_DAEMON,
      0,
      HOSTED_INDEX,
    ]);
    expect(after[PENDING]).toBeUndefined();
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("a record older than 30 minutes is dropped on reopen, with no permission check", async () => {
  const browser = await launch();
  try {
    const first = await browser.newPage();
    await open(first, { hangPermission: true });
    const store = await confirmThenClose(first);
    const stale = {
      ...store,
      [PENDING]: {
        ...(store[PENDING] as Store),
        createdAt: Date.now() - 31 * 60 * 1000,
      },
    };

    const page = await browser.newPage();
    const errors = await open(page, {
      store: stale,
      route: "/dashboard",
      granted: true,
    });
    await expect
      .poll(async () => (await state(page)).toasts)
      .toEqual([
        "error:ZKas wasn't turned on: the setup expired. Nothing was saved. Choose ZKas Mainnet in Settings to try again.",
      ]);
    const after = await state(page);
    expect(after.store[PENDING]).toBeUndefined();
    expect(after.store["local:settings"]).toEqual(SETTINGS);
    expect(after.contains).toEqual([]);
    expect(after.calls).toEqual([]);
    await expect(page.getByText("Showing Kaspa")).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("an account changed before reopen aborts the setup: nothing saved, record cleared", async () => {
  const browser = await launch();
  try {
    const first = await browser.newPage();
    await open(first, { hangPermission: true });
    const store = await confirmThenClose(first);
    // Another window picked account 1 while the prompt was up.
    const moved = {
      ...store,
      "local:wallet-settings": { ...WALLET_SETTINGS, selectedAccountIndex: 1 },
    };

    const page = await browser.newPage();
    const errors = await open(page, {
      store: moved,
      route: "/dashboard",
      granted: true,
    });
    await expect
      .poll(async () => (await state(page)).toasts)
      .toEqual([
        "info:Finishing ZKas setup…",
        "error:ZKas wasn't turned on: Selected ZKas account changed. Review and retry. Nothing was saved.",
      ]);
    const after = await state(page);
    expect(after.store[PENDING]).toBeUndefined();
    expect(after.store["local:settings"]).toEqual(SETTINGS);
    expect(after.writes).toBe(0);
    expect(after.calls).toEqual([
      "selected",
      `birthday:${HOSTED_DAEMON}:mainnet`,
    ]);
    await expect(page.getByText("Showing Kaspa")).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("with no pending setup, the dashboard and Settings check no permission and write nothing", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = await open(page, { route: "/dashboard", granted: true });
    await expect(page.getByText("Showing Kaspa")).toBeVisible();
    await page.getByRole("link", { name: "Open settings" }).click();
    await expect(
      page.getByRole("button", { name: "Network Mainnet" }),
    ).toBeVisible();
    await settle(page);
    const after = await state(page);
    expect(after.contains).toEqual([]);
    expect(after.permissions).toEqual([]);
    expect(after.calls).toEqual([]);
    expect(after.toasts).toEqual([]);
    expect(after.writes).toBe(0);
    expect(after.pendingWrites).toBe(0);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

// Comments may mention "await"; only code counts.
const code = (source: string) => source.replace(/\/\/.*$/gm, "");

test("the permission request runs before any await in the click path", () => {
  const hook = code(readFileSync("hooks/useZKasDaemonSetup.ts", "utf8"));
  // start(): the pending record's write is started, not awaited, and the
  // request follows with no await in between.
  const start = hook.slice(
    hook.indexOf("const start ="),
    hook.indexOf("browser.permissions.request"),
  );
  expect(start.length).toBeGreaterThan(0);
  expect(start).not.toMatch(/\bawait\b/);
  expect(start).toContain("startPendingZKasConnect({");
  expect(hook.match(/browser\.permissions\.request/g)).toHaveLength(1);
  // …and that write is a plain call: not async, no await inside.
  const lib = code(readFileSync("lib/zkas/pending-connect.ts", "utf8"));
  const record = lib.slice(
    lib.indexOf("export function startPendingZKasConnect("),
    lib.indexOf("export async function readPendingZKasConnect"),
  );
  expect(record.length).toBeGreaterThan(0);
  expect(record).not.toMatch(/\b(await|async)\b/);
  expect(record).toContain(
    "storage.setItem(ZKAS_PENDING_CONNECT_KEY, pending)",
  );
  // connect() calls start() first thing.
  const connect = hook.slice(
    hook.indexOf("const connect = async"),
    hook.indexOf("start(input)"),
  );
  expect(connect.length).toBeGreaterThan(0);
  expect(connect).not.toMatch(/\bawait\b/);

  const consent = readFileSync("components/zkas/ZKasDaemonConsent.tsx", "utf8");
  const confirm = code(consent).slice(
    code(consent).indexOf("const confirm = async"),
    code(consent).indexOf("connect({"),
  );
  expect(confirm.length).toBeGreaterThan(0);
  expect(confirm).not.toMatch(/\bawait\b/);
  // The sheet hands its click to confirm() synchronously.
  expect(code(consent)).toContain(
    "onConfirm={asking ? () => void confirm() : accept}",
  );

  // The shared sheet's Confirm calls onConfirm itself, not a wrapper.
  const ui = code(readFileSync("components/swap-bridge/ui.tsx", "utf8"));
  const sheetSource = ui.slice(
    ui.indexOf("export function TermsSheet("),
    ui.indexOf("export function TermsGate("),
  );
  expect(sheetSource.length).toBeGreaterThan(0);
  expect(sheetSource).toContain("onClick={onConfirm}");
  expect(sheetSource.match(/onConfirm\b/g)).toHaveLength(3);
  expect(sheetSource).not.toMatch(/\b(await|async)\b/);

  // ZKas settings' Save reaches connect() with no await on the way.
  const settings = code(
    readFileSync("components/screens/zkas/ZKasSettings.tsx", "utf8"),
  );
  const save = settings.slice(
    settings.indexOf("const save = async"),
    settings.indexOf("connect({", settings.indexOf("const save = async")),
  );
  expect(save.length).toBeGreaterThan(0);
  expect(save).toContain("setSaving(true)");
  // The slice ends at "await connect(": that await is the click's first.
  expect(save.replace(/\bawait\s*$/, "")).not.toMatch(/\bawait\b/);
  // And the Connect button hands its click to save() synchronously.
  expect(settings).toContain("onConnect={() => void save()}");
  expect(
    code(readFileSync("ui/popup/zkas-service/ZKasServicePage.tsx", "utf8")),
  ).toContain("onClick={onConnect}");
  expect(settings.match(/\bsave\(/g)).toHaveLength(1);
});

test("the Bridge T&C gate keeps its look and behaviour on the shared sheet", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = await open(page, { route: "/bridge" });
    const gate = page.getByRole("dialog", {
      name: "Bridge Terms & Conditions",
    });
    await expect(gate).toBeVisible();
    await expect(
      gate.getByRole("heading", { name: "Bridge Terms & Conditions" }),
    ).toBeVisible();
    await expect(gate.getByRole("link", { name: "T&C" })).toHaveAttribute(
      "href",
      "https://kastle.cc/term-and-conditions",
    );
    await expect(gate).toContainText(
      "I have read and agree to the Bridge T&C.",
    );
    const confirm = gate.getByRole("button", { name: "Confirm" });
    await expect(confirm).toBeDisabled();
    const checkbox = gate.getByRole("checkbox", {
      name: "Agree to the Bridge T&C",
    });
    // The gate keeps the regular spacing; only the ZKas consent is compact.
    await expect(gate).toHaveClass(/(^| )py-4( |$)/);
    await expect(checkbox.locator("..")).toHaveClass(
      "flex items-center justify-between gap-2 px-6 pb-10 pt-2 text-sm text-white",
    );
    await expect(gate.getByRole("button", { name: "Cancel" })).toHaveClass(
      "rounded-lg px-5 py-[22px] text-[15px] font-semibold text-daintree-400",
    );
    await checkbox.click();
    await expect(confirm).toBeEnabled();
    await gate.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByText("Dashboard")).toBeVisible();
    expect(errors).toEqual([]);

    // Escape leaves the flow too.
    const again = await browser.newPage();
    const againErrors = await open(again, { route: "/bridge" });
    await expect(
      again.getByRole("dialog", { name: "Bridge Terms & Conditions" }),
    ).toBeVisible();
    await again.keyboard.press("Escape");
    await expect(again.getByText("Dashboard")).toBeVisible();
    expect(againErrors).toEqual([]);
  } finally {
    await browser.close();
  }
});

// The real stylesheet (Tailwind over entrypoints/main.css, Figtree inlined),
// so the sheet can be measured at the popup's 375 × 600.
let popupStyles = "";
async function stylesheet() {
  if (popupStyles) return popupStyles;
  const root = process.cwd();
  const from = resolve(root, "entrypoints/main.css");
  const { css } = await postcss([
    tailwindcss({ config: resolve(root, "tailwind.config.js") }),
  ]).process(readFileSync(from, "utf8"), { from });
  const result = await build({
    stdin: { contents: css, resolveDir: dirname(from), loader: "css" },
    bundle: true,
    write: false,
    loader: { ".woff2": "dataurl", ".woff": "dataurl" },
  });
  stop();
  popupStyles = result.outputFiles[0].text;
  return popupStyles;
}

const POPUP = { width: 375, height: 600 };

// Fitting exactly is not enough: 12 px text sets up to ~3.6 % wider on Linux
// (whole-pixel glyph advances) than on macOS, and that re-wraps lines. Every
// state keeps at least one 12 px text line (16 px) plus 8 px of room free.
const SPARE = 24;

// Reasons a connect can fail with before anything is saved, each shown in
// the alert. The longest wrap to three or four lines.
const FAILURES = [
  "ZKas is not supported for this wallet type or passphrase",
  "ZKas sources changed in another window. Review and retry.",
  "ZKas daemon changed in another window. Review and retry.",
  "Kastle network changed. Review the daemon setting again.",
  "Settings update locking is unavailable in this browser",
  "Wallet update locking is unavailable in this browser",
  "Allow Kastle access to the selected ZKas daemon first",
  "Settings changed in another window. Review and retry.",
  "Wallets changed in another window. Review and retry.",
  "Selected ZKas account changed. Review and retry.",
];

async function measure(page: Page) {
  await page.evaluate(async () => {
    await Promise.all(
      ["400", "500", "600"].map((weight) =>
        document.fonts.load(`${weight} 14px Figtree`),
      ),
    );
    await document.fonts.ready;
  });
  return sheet(page).evaluate((dialog) => {
    // The block that scrolls: the nearest overflow-y:auto above the terms.
    let block = dialog.querySelector(
      '[aria-label="Hosted service terms"], [aria-label="Sites Kastle will reach"]',
    );
    while (block && getComputedStyle(block).overflowY !== "auto")
      block = block.parentElement;
    const box = dialog.getBoundingClientRect();
    const alert = dialog.querySelector('[role="alert"]');
    return {
      figtree: document.fonts.check("14px Figtree"),
      dialogTop: box.top,
      dialogBottom: box.bottom,
      viewport: innerHeight,
      scrollHeight: block!.scrollHeight,
      clientHeight: block!.clientHeight,
      // How far the content can still grow before the block must scroll:
      // the bottom-pinned sheet first grows up to the top of the popup.
      room: box.top + block!.clientHeight - block!.scrollHeight,
      alertHeight: alert ? alert.getBoundingClientRect().height : 0,
    };
  });
}

async function expectAllInView(page: Page, label: string) {
  const fit = await measure(page);
  test
    .info()
    .annotations.push({ type: label, description: JSON.stringify(fit) });
  expect(fit.figtree).toBe(true);
  expect(fit.dialogTop).toBeGreaterThanOrEqual(0);
  expect(fit.dialogBottom).toBeLessThanOrEqual(fit.viewport);
  // Nothing hides below the fold of the terms block…
  expect(fit.scrollHeight).toBeLessThanOrEqual(fit.clientHeight);
  // …with room for a line more on another platform.
  expect(fit.room).toBeGreaterThanOrEqual(SPARE);
  const onStep2 = (await agree(page).count()) === 0;
  const parts = onStep2
    ? [
        sheet(page).getByRole("heading", {
          name: "Allow Kastle to connect",
        }),
        sheet(page).getByText(/^Your browser will ask .* two sites\.$/),
        sheet(page).getByText(
          "Shows your balance and past transactions, prepares payments",
        ),
        sheet(page).getByText("Used for message history access"),
        sheet(page).getByText("If Kastle closes, open it again to finish."),
        sheet(page).getByRole("button", { name: "Back" }),
        confirmButton(page),
      ]
    : [
        sheet(page).getByRole("heading", { name: "ZKas Terms & Conditions" }),
        sheet(page).getByText(/^ZKas is a privacy \(shielded\) network\./),
        ...TERMS.map((term) =>
          sheet(page).getByRole("listitem").filter({ hasText: term }),
        ),
        sheet(page).getByRole("button", { name: "Use my own service" }),
        sheet(page).getByText("I have read and agree to these terms."),
        agree(page),
        sheet(page).getByRole("button", { name: "Cancel" }),
        confirmButton(page),
      ];
  // Fully on screen and not clipped by the scrolling block.
  for (const part of parts) await expect(part).toBeInViewport({ ratio: 1 });
}

test("at the popup's 375 × 600 the whole ZKas consent shows, with and without an error", async () => {
  const styles = await stylesheet();
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: POPUP });
    const errors = await open(page, {
      styles,
      permits: [false],
      birthdayFailures: 1,
      settings: TESTNET,
    });
    await pickNetwork(page, ZKAS);
    await expect(sheet(page)).toBeVisible();
    await expectAllInView(page, "open");

    await toStep2(page);
    await expectAllInView(page, "step-2");
    await confirmButton(page).click();
    await expect(sheet(page).getByRole("alert")).toContainText(
      "Kastle needs browser permission",
    );
    await expectAllInView(page, "denied");
    await expect(sheet(page).getByRole("alert")).toBeInViewport({ ratio: 1 });

    // A failed connect's alert too.
    await confirmButton(page).click();
    await expect(sheet(page).getByRole("alert")).toContainText(
      "ZKas wallet service not connected",
    );
    await expectAllInView(page, "daemon-down");
    await expect(sheet(page).getByRole("alert")).toBeInViewport({ ratio: 1 });

    for (const failure of FAILURES) {
      await page.evaluate((message) => {
        (window as unknown as { __birthdayError: string }).__birthdayError =
          message;
      }, failure);
      await confirmButton(page).click();
      await expect(sheet(page).getByRole("alert")).toHaveText(
        `ZKas wallet service not connected: ${failure.replace(/\.$/, "")}. Nothing was saved.`,
      );
      await expectAllInView(page, failure);
      await expect(sheet(page).getByRole("alert")).toBeInViewport({
        ratio: 1,
      });
    }
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});
