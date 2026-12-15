import { chromium, expect, test, type Page } from "@playwright/test";
import { build, stop } from "esbuild";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { formatZkasAmount } from "@/lib/zkas/amount";

// The dashboard on ZKas Mainnet. The real ZKasDashboard, DashboardFrame,
// TokenRow, ZKasAsset (the detail it opens), GeneralHeader and the account
// state hook run under the real SettingsProvider over an in-memory WXT
// `storage`. Stubbed: the popup client (the background boundary), the wallet
// manager, keyring, side menu and backup warning.
const mocks: Record<string, string> = {
  "@/lib/zkas/popup-client": `
    export const getZKasPublicAccount = async () => {
      window.__calls.push('account');
      if (window.__accountError) throw new Error(window.__accountError);
      return window.__account;
    };
    export const getZKasPaymentRecord = async () => {
      window.__calls.push('record');
      return window.__record;
    };
    export const clearZKasPaymentRecord = async () => {
      window.__calls.push('clear');
    };
    export const getZKasState = async () => {
      window.__calls.push('state');
      return { ...window.__state, balanceSompi: BigInt(window.__state.balanceSompi) };
    };
    export const getZKasHistory = async () => {
      window.__calls.push('history');
      return { rows: [], pendingOutgoing: [], recoverableHistory: true };
    };`,
  "@/hooks/wallet/useWalletManager": `
    export default function useWalletManager() {
      return {
        account: { name: 'Shielded', address: 'zkas:qselected' },
        wallet: { id: 'w1', type: 'zkasSeed' },
        walletSettings: { selectedWalletId: 'w1', selectedAccountIndex: 0 },
      };
    }`,
  "@/hooks/useKeyring":
    "export default function useKeyring() { return { keyringLock: async () => {} }; }",
  "@/components/side-menu/SideMenu":
    "export function SideMenu({isOpen}) { return isOpen ? <p>Wallet switcher</p> : null; }",
  "@/components/dashboard/BackupWarning":
    "export default function BackupWarning() { return null; }",
};

const entry = `
  import * as React from 'react';
  import {createRoot} from 'react-dom/client';
  import {createMemoryRouter, Link, RouterProvider} from 'react-router-dom';
  import {SettingsProvider} from '@/contexts/SettingsContext';
  import {useSettings} from '@/hooks/useSettings';
  import ZKasDashboard from '@/components/screens/zkas/ZKasDashboard';
  import ZKasAsset from '@/components/screens/zkas/ZKasAsset';
  // WXT auto-imports these in the extension build.
  Object.assign(window, {useCallback: React.useCallback, useContext: React.useContext});
  const landed = (name) => <div><p>{name}</p><Link to="/dashboard">Home</Link></div>;
  const router = createMemoryRouter([
    {path: '/dashboard', element: <ZKasDashboard/>},
    {path: '/zkas-asset', element: <ZKasAsset/>},
    {path: '/zkas/send', element: landed('ZKas send screen')},
    {path: '/receive/zkas', element: landed('ZKas receive screen')},
    {path: '/zkas/settings', element: landed('ZKas daemon screen')},
    {path: '/asset-search', element: landed('Asset search screen')},
  ], {initialEntries: ['/dashboard']});
  // As the popup's WalletDashboard: nothing renders until settings load.
  function SettingsLoaded({children}) {
    const [, , isLoading] = useSettings();
    return isLoading ? null : children;
  }
  createRoot(document.getElementById('root')).render(
    <SettingsProvider><SettingsLoaded><RouterProvider router={router}/></SettingsLoaded></SettingsProvider>,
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
        name: "dashboard-boundaries",
        setup(plugin) {
          plugin.onResolve({ filter: /\.css$/ }, () => ({
            path: "css",
            namespace: "dashboard-css",
          }));
          plugin.onLoad({ filter: /.*/, namespace: "dashboard-css" }, () => ({
            contents: "",
            loader: "js",
          }));
          // A relative import of a stubbed module is stubbed too.
          plugin.onResolve({ filter: /^\.\.?\// }, (args) => {
            if (!args.importer || args.importer.startsWith("dashboard-mock"))
              return undefined;
            const key = stripExt(
              `@/${relative(root, resolve(dirname(args.importer), args.path))}`,
            );
            return key in mocks
              ? { path: key, namespace: "dashboard-mock" }
              : undefined;
          });
          plugin.onResolve({ filter: /^@\// }, (args) => {
            const key = stripExt(args.path);
            if (key in mocks) return { path: key, namespace: "dashboard-mock" };
            const rel = args.path.slice(2);
            const found = [
              rel,
              `${rel}.ts`,
              `${rel}.tsx`,
              `${rel}/index.ts`,
              `${rel}/index.tsx`,
            ].find(
              (candidate) =>
                existsSync(resolve(root, candidate)) &&
                statSync(resolve(root, candidate)).isFile(),
            );
            return found ? { path: resolve(root, found) } : undefined;
          });
          plugin.onLoad(
            { filter: /.*/, namespace: "dashboard-mock" },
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

const ACCOUNT = {
  walletId: "w1",
  accountIndex: 0,
  network: "mainnet",
  address: "zkas:qshieldedaddress0000",
};
const SOMPI = "1234500000";
const BALANCE = formatZkasAmount(BigInt(SOMPI));
const SETTINGS = {
  networkId: "mainnet",
  currency: "USD",
  lockTimeout: 5,
  hideBalances: false,
  preview: true,
  activeChain: "zkas",
  zkasDaemonUrls: { mainnet: "https://wallet.zkas.info/daemon" },
};

async function open(
  page: Page,
  {
    settings = SETTINGS as Store,
    account = ACCOUNT as Store | null,
    accountError = "",
    state = { balanceSompi: SOMPI, synced: true, missingHistory: false },
    record = null as Store | null,
  } = {},
) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(
    (seed) => {
      const store = new Map<string, unknown>(Object.entries(seed.store));
      const watchers = new Map<string, Set<(v: unknown) => void>>();
      Object.assign(window, {
        __calls: [] as string[],
        __account: seed.account,
        __accountError: seed.accountError,
        __state: seed.state,
        __record: seed.record,
        __store: () => Object.fromEntries(store),
        storage: {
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
        },
      });
    },
    {
      store: {
        "local:settings": settings,
        "local:zkas-experimental-enabled": true,
      } as Store,
      account,
      accountError,
      state,
      record,
    },
  );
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
  await page.goto("https://zkas-dashboard.invalid/");
  return errors;
}

const calls = (page: Page) =>
  page.evaluate(() => (window as unknown as { __calls: string[] }).__calls);

const headline = (page: Page) => page.locator("span.text-4xl");
const row = (page: Page) => page.getByTestId("zkas-row");
const action = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
// The frame's eye toggle (the Kaspa dashboard's markup, unlabelled).
const eye = (page: Page) => page.locator("button.mx-auto.p-4");

async function launch() {
  return chromium.launch({
    headless: true,
    executablePath: process.env.KASTLE_TEST_CHROMIUM_EXECUTABLE,
  });
}

test("a synced account shows its shielded balance in ZKAS with only ZKas actions", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = await open(page);
    await expect(page.getByRole("status")).toHaveText(
      "Shielded balance synced",
    );
    await expect(headline(page)).toHaveText(`${BALANCE} ZKAS`);
    await expect(page.getByText("ZKas Mainnet · Experimental")).toBeVisible();
    await expect(page.getByText("You’re in testnet mode")).toHaveCount(0);
    // Kaspa-only chrome is absent.
    await expect(page.getByText("Deploy", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Mint", { exact: true })).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Search assets" }),
    ).toHaveCount(0);
    for (const tab of ["NFT", "Names", "Text"])
      await expect(page.getByText(tab, { exact: true })).toHaveCount(0);
    await expect(page.getByText("Assets", { exact: true })).toBeVisible();
    // The one asset row: ZKAS with the same balance.
    await expect(row(page).locator('[data-part="ticker"]')).toHaveText("ZKAS");
    await expect(row(page).locator('[data-part="balance"]')).toHaveText(
      BALANCE,
    );
    await expect(action(page, "Send")).toBeEnabled();
    await expect(action(page, "Receive")).toBeEnabled();
    await expect(page.getByRole("button", { name: "Refresh" })).toHaveCount(0);
    // The dashboard never asks for history.
    expect(await calls(page)).toEqual(["account", "record", "state"]);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("hidden balances mask the headline and the row; the eye shows them", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = await open(page, {
      settings: { ...SETTINGS, hideBalances: true },
    });
    await expect(page.getByRole("status")).toHaveText(
      "Shielded balance synced",
    );
    await expect(headline(page)).toHaveText("***** ZKAS");
    await expect(row(page).locator('[data-part="balance"]')).toHaveText(
      "*****",
    );
    await expect(row(page)).not.toContainText(BALANCE);

    await eye(page).click();
    await expect(headline(page)).toHaveText(`${BALANCE} ZKAS`);
    await expect(row(page).locator('[data-part="balance"]')).toHaveText(
      BALANCE,
    );
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { __store: () => Store }).__store()[
            "local:settings"
          ],
      ),
    ).toMatchObject({ hideBalances: false });

    await eye(page).click();
    await expect(headline(page)).toHaveText("***** ZKAS");
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("Send, Receive and the ZKAS row open their screens; the detail goes back to the dashboard", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = await open(page);
    await expect(action(page, "Send")).toBeEnabled();

    await action(page, "Send").click();
    await expect(page.getByText("ZKas send screen")).toBeVisible();
    await page.getByRole("link", { name: "Home" }).click();

    await action(page, "Receive").click();
    await expect(page.getByText("ZKas receive screen")).toBeVisible();
    await page.getByRole("link", { name: "Home" }).click();

    await row(page).click();
    await expect(
      page.getByRole("heading", { name: "Recent activity" }),
    ).toBeVisible();
    await expect(page.getByText("ZKAS", { exact: true })).toBeVisible();
    await expect(
      page.getByText("ZKas Mainnet · Experimental", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(ACCOUNT.address)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Configure ZKas daemon" }),
    ).toBeVisible();
    // The detail asks for history; the dashboard did not.
    await expect
      .poll(async () => (await calls(page)).filter((c) => c === "history"))
      .toEqual(["history"]);

    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(row(page)).toBeVisible();
    await expect(action(page, "Send")).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("while syncing, Send waits, Receive works and Refresh reloads the state", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = await open(page, {
      state: { balanceSompi: SOMPI, synced: false, missingHistory: false },
    });
    await expect(page.getByRole("status")).toHaveText(
      "ZKas is still syncing. Balance is not final.",
    );
    await expect(headline(page)).toHaveText(`${BALANCE} ZKAS`);
    await expect(action(page, "Send")).toBeDisabled();
    await expect(action(page, "Receive")).toBeEnabled();
    const refresh = page.getByRole("button", { name: "Refresh" });
    await expect(refresh).toBeEnabled();
    expect((await calls(page)).filter((c) => c === "state")).toHaveLength(1);

    await refresh.click();
    await expect
      .poll(async () => (await calls(page)).filter((c) => c === "state"))
      .toHaveLength(2);
    await expect(page.getByRole("status")).toHaveText(
      "ZKas is still syncing. Balance is not final.",
    );
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("an unresolved payment blocks Send and Review opens the recovery on the detail", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = await open(page, {
      record: {
        status: "submitting",
        txid: "ab".repeat(32),
        selection: { walletId: "w1", accountIndex: 0, network: "mainnet" },
      },
    });
    await expect(page.getByRole("status")).toHaveText(
      "Shielded balance synced",
    );
    await expect(action(page, "Send")).toBeDisabled();
    await expect(
      page.getByText(
        "A previous ZKas payment needs review before another send.",
      ),
    ).toBeVisible();

    await page.getByRole("button", { name: "Review" }).click();
    await expect(
      page.getByRole("button", { name: "I checked history; clear warning" }),
    ).toBeVisible();
    await expect(page.getByRole("alert").first()).toContainText(
      "possibly being submitted",
    );
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("with no ZKas account the dashboard explains and disables both actions", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = await open(page, {
      account: null,
      accountError: "The selected wallet has no ZKas account",
    });
    await expect(page.getByRole("status")).toHaveText(
      "The selected wallet has no ZKas account",
    );
    await expect(headline(page)).toHaveText("—");
    await expect(action(page, "Send")).toBeDisabled();
    await expect(action(page, "Receive")).toBeDisabled();
    await expect(
      page.getByText(
        "Choose a ZKas wallet from the wallet switcher, or import a spending seed in Import Wallet.",
      ),
    ).toBeVisible();
    await expect(row(page)).toHaveCount(0);
    expect(await calls(page)).toEqual(["account"]);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("the router shows ZKasDashboard on ZKas Mainnet and ZKasAsset at /zkas-asset; ZKas send goes back", () => {
  const router = readFileSync("entrypoints/popup/router.tsx", "utf8");
  expect(router).toContain(
    "if (isZKasActive(settings, enabled)) return <ZKasDashboard />;",
  );
  const zkasAsset = router.slice(
    router.indexOf('path: "zkas-asset"'),
    router.indexOf("</ZKasOnly>", router.indexOf('path: "zkas-asset"')),
  );
  expect(zkasAsset).toContain("<ZKasAsset />");
  expect(zkasAsset).not.toContain("Navigate");
  // ZKas send's path is unchanged: ordinary popups depend on it.
  expect(router).toContain('path: "zkas/send"');

  const send = readFileSync("components/screens/zkas/ZKasSend.tsx", "utf8");
  expect(send).toContain(
    'step === "confirm" ? setStep("details") : navigate(-1)',
  );
});
