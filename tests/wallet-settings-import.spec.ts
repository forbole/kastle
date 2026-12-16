import { expect, test, type Page } from "@playwright/test";
import { build, stop } from "esbuild";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

// Import Accounts (the screen after a recovery phrase import) toggles more
// accounts on and submits. The real RecoveryPhraseManageAccounts,
// ManageAccounts, useAccountManager, useWalletEditor, WalletManagerProvider
// and useStorageState (with its locked, snapshot-checked wallet-settings
// write) run over an in-memory WXT `storage`. Only the background signers,
// the rpc client, the wasm key/address classes, the account row, toasts and
// analytics are stubbed.
const mocks: Record<string, string> = {
  "@/wasm/core/kaspa": `
    export class PublicKey {
      constructor(key) { this.key = key; }
      toAddress(network) { return { toString: () => 'kaspa:' + network + ':' + this.key }; }
    }
    export const Address = { validate: () => true };
    export const sompiToKaspaString = (v) => String(v);`,
  "@/lib/kaspa": "export const deriveKaspaAddress = () => undefined;",
  "@/lib/wallet/account-factory":
    "export class LegacyAccountFactory {} export class AccountFactory {}",
  "@/lib/migrations/wallet-settings": `
    export const WALLET_SETTINGS_VERSION = 1;
    export const migrateWalletSettings = async (prev) => prev;`,
  "@/hooks/useKeyring": "export default function useKeyring() { return {}; }",
  "@/hooks/useRpcClientStateful": `
    const rpcClient = {
      getBalancesByAddresses: async () => ({ entries: [] }),
      addEventListener() {},
      removeEventListener() {},
      subscribeUtxosChanged: async () => {},
      unsubscribeUtxosChanged: async () => {},
    };
    const value = { rpcClient, networkId: 'mainnet' };
    export default function useRpcClientStateful() { return value; }`,
  "@/hooks/wallet/useKaspaBackgroundSigner": `
    const signer = {
      getPublicKeys: async ({ accountIndex }) => ({ publicKeys: ['pk' + accountIndex] }),
    };
    export default function useKaspaBackgroundSigner() { return signer; }`,
  "@/hooks/wallet/useEvmBackgroundSigner": `
    const signer = {
      getPublicKey: async ({ accountIndex }) => ({ publicKey: '0xevm' + accountIndex }),
    };
    export default function useEvmBackgroundSigner() { return signer; }`,
  "@/hooks/useSettings": `
    const value = [{ networkId: 'mainnet', isLegacyEvmAddressEnabled: false }, async () => {}];
    export function useSettings() { return value; }`,
  "@/hooks/useAnalytics": `
    export default function useAnalytics() {
      return { emitAccountCreated: (e) => window.__created.push(e.sender) };
    }`,
  "@/components/Toast": `export default {
    success(m) { window.__toasts.push('success:' + m); },
    error(m) { window.__toasts.push('error:' + m); },
    info(m) { window.__toasts.push('info:' + m); },
  };`,
  "@/components/screens/Settings": "export const explorerTxLinks = {};",
  "@/lib/zkas/popup-client":
    "export const forgetZKasWalletOnDaemons = async () => undefined;",
  "@/lib/wallet-lifecycle": `
    export class WalletSecretCleanupError extends Error {}
    export const removeWalletAndSecretLocked = async () => ({ noWallet: false });`,
  "@/components/screens/full-pages/account-management/AccountItem": `
    import { useFormContext } from 'react-hook-form';
    export function AccountItem({ accountIndex }) {
      const { register } = useFormContext();
      return <label><input type="checkbox" aria-label={'Account ' + accountIndex}
        {...register(accountIndex + '.active')} />Account {accountIndex}</label>;
    }`,
  "@/components/screens/full-pages/account-management/AdvancedSettingsModal":
    "export default function AdvancedSettingsModal() { return null; }",
  "@/components/screens/Splash":
    "export default function Splash() { return <p>Loading</p>; }",
  "@sentry/react": "export const captureException = () => {};",
};

const entry = `
  import * as React from 'react';
  import {createRoot} from 'react-dom/client';
  import {createMemoryRouter, RouterProvider} from 'react-router-dom';
  import {WalletManagerProvider} from '@/contexts/WalletManagerContext';
  import RecoveryPhraseManageAccounts from '@/components/screens/full-pages/RecoveryPhraseManageAccounts';
  // WXT auto-imports these in the extension build.
  Object.assign(window, {
    useCallback: React.useCallback, useContext: React.useContext,
    useEffect: React.useEffect, useRef: React.useRef, useState: React.useState,
  });
  const router = createMemoryRouter([
    {path: '/manage-accounts/recovery-phrase/:walletId/:action', element: <RecoveryPhraseManageAccounts/>},
    {path: '/accounts-imported', element: <p>Accounts imported</p>},
  ], {initialEntries: ['/manage-accounts/recovery-phrase/w1/import']});
  createRoot(document.getElementById('root')).render(
    <WalletManagerProvider><RouterProvider router={router}/></WalletManagerProvider>,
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
        name: "import-boundaries",
        setup(plugin) {
          plugin.onResolve({ filter: /\.css$/ }, () => ({
            path: "css",
            namespace: "import-css",
          }));
          plugin.onLoad({ filter: /.*/, namespace: "import-css" }, () => ({
            contents: "",
            loader: "js",
          }));
          plugin.onResolve({ filter: /^@sentry\/react$/ }, (args) => ({
            path: args.path,
            namespace: "import-mock",
          }));
          plugin.onResolve({ filter: /^\.\.?\// }, (args) => {
            if (!args.importer || args.importer.startsWith("import-mock"))
              return undefined;
            const key = stripExt(
              `@/${relative(root, resolve(dirname(args.importer), args.path))}`,
            );
            return key in mocks
              ? { path: key, namespace: "import-mock" }
              : undefined;
          });
          plugin.onResolve({ filter: /^@\// }, (args) => {
            const key = stripExt(args.path);
            if (key in mocks) return { path: key, namespace: "import-mock" };
            const rel = args.path.slice(2);
            const found = [rel, `${rel}.ts`, `${rel}.tsx`].find((candidate) =>
              existsSync(resolve(root, candidate)),
            );
            return found ? { path: resolve(root, found) } : undefined;
          });
          plugin.onLoad({ filter: /.*/, namespace: "import-mock" }, (args) => ({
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
type StoredAccount = {
  index: number;
  name: string;
  address: string;
  publicKeys?: string[];
  evmPublicKey?: string;
};
type StoredWallet = {
  id: string;
  accounts: StoredAccount[];
  isLegacyWalletEnabled?: boolean;
  name?: string;
};
type StoredSettings = {
  wallets: StoredWallet[];
  selectedWalletId?: string;
  selectedAccountIndex?: number;
};

// Account 0 as importWalletByMnemonic stores it, already migrated.
const WALLET_SETTINGS = {
  wallets: [
    {
      id: "w1",
      type: "mnemonic",
      name: "Wallet 1",
      backed: false,
      accounts: [
        {
          index: 0,
          name: "Account 0",
          address: "kaspa:mainnet:pk0",
          publicKeys: ["pk0"],
          evmPublicKey: "0xevm0",
        },
      ],
    },
  ],
  selectedWalletId: "w1",
  selectedAccountIndex: 0,
  lastRecoveryPhraseNumber: 1,
  lastPrivateKeyNumber: 0,
  version: 1,
};

async function open(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(
    (seed) => {
      const store = new Map<string, unknown>(Object.entries(seed));
      const watchers = new Map<string, Set<(v: unknown) => void>>();
      const clone = <T>(v: T): T =>
        v === undefined ? v : JSON.parse(JSON.stringify(v));
      Object.assign(window, {
        __toasts: [] as string[],
        __writes: 0,
        __created: [] as string[],
        __store: () => Object.fromEntries(store),
        // A write from another window whose change event has not arrived yet.
        __setRaw: (key: string, value: unknown) => store.set(key, clone(value)),
        // Structured clones both ways, as chrome.storage does.
        storage: {
          getItem: async (key: string, opts?: { fallback?: unknown }) =>
            store.has(key) ? clone(store.get(key)) : (opts?.fallback ?? null),
          setItem: async (key: string, value: unknown) => {
            if (key === "local:wallet-settings")
              (window as unknown as { __writes: number }).__writes += 1;
            store.set(key, clone(value));
            for (const cb of watchers.get(key) ?? []) cb(clone(value));
          },
          watch: (key: string, cb: (v: unknown) => void) => {
            if (!watchers.has(key)) watchers.set(key, new Set());
            watchers.get(key)!.add(cb);
            return () => watchers.get(key)!.delete(cb);
          },
        },
      });
    },
    { "local:wallet-settings": WALLET_SETTINGS } as Store,
  );
  await page.route("**/*", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/app.js")
      await route.fulfill({ contentType: "text/javascript", body: script });
    else
      await route.fulfill({
        contentType: "text/html",
        body: '<div id="root"></div><script src="/app.js"></script>',
      });
  });
  // https: navigator.locks needs a secure context.
  await page.goto("https://import.invalid/");
  await expect(page.getByRole("checkbox", { name: "Account 1" })).toBeVisible();
  return errors;
}

const state = (page: Page) =>
  page.evaluate(() => {
    const self = window as unknown as {
      __store: () => Store;
      __toasts: string[];
      __created: string[];
      __writes: number;
    };
    return {
      settings: self.__store()["local:wallet-settings"] as StoredSettings,
      toasts: self.__toasts,
      created: self.__created,
      writes: self.__writes,
    };
  });

// Clicks Import and waits for either outcome: the redirect or a toast.
async function submitted(page: Page) {
  await page.getByRole("button", { name: "Import Wallet" }).click();
  await expect
    .poll(async () => {
      const { toasts } = await state(page);
      return toasts.length
        ? toasts
        : (await page.getByText("Accounts imported").count()) > 0;
    })
    .toBe(true);
}

test("importing with account 1 toggled on succeeds on the first click", async ({
  page,
}) => {
  const errors = await open(page);
  await page.getByRole("checkbox", { name: "Account 1" }).check();
  const before = await state(page);
  await submitted(page);
  const after = await state(page);
  // One write: the accounts and the legacy flag land together or not at all.
  expect(after.writes - before.writes).toBe(1);
  const wallet = after.settings.wallets[0];
  expect(wallet.accounts).toEqual([
    {
      index: 0,
      name: "Account 0",
      address: "kaspa:mainnet:pk0",
      publicKeys: ["pk0"],
      evmPublicKey: "0xevm0",
    },
    {
      index: 1,
      name: "Account 1",
      address: "kaspa:mainnet:pk1",
      publicKeys: ["pk1"],
      evmPublicKey: "0xevm1",
    },
  ]);
  // Every stored account carries its EVM key, so a later pass has nothing
  // left to add (that second change was what failed the second click).
  for (const account of wallet.accounts)
    expect(account.evmPublicKey).toMatch(/^0x/);
  expect(wallet.isLegacyWalletEnabled).toBe(false);
  expect(after.settings.selectedAccountIndex).toBe(0);
  expect(after.created).toEqual(["kaspa:mainnet:pk1"]);
  expect(errors).toEqual([]);
});

test("a write from another window before the click survives the import", async ({
  page,
}) => {
  const errors = await open(page);
  await page.getByRole("checkbox", { name: "Account 1" }).check();
  // Another window renames the wallet and adds a second one; this window's
  // change event has not arrived yet.
  await page.evaluate((seed) => {
    const next = JSON.parse(JSON.stringify(seed));
    next.wallets[0].name = "Renamed elsewhere";
    next.wallets.push({
      id: "w2",
      type: "privateKey",
      name: "Wallet 2",
      backed: true,
      accounts: [{ index: 0, name: "Account 0", address: "kaspa:other" }],
    });
    (
      window as unknown as { __setRaw: (k: string, v: unknown) => void }
    ).__setRaw("local:wallet-settings", next);
  }, WALLET_SETTINGS);
  await submitted(page);
  const after = await state(page);
  expect(after.settings.wallets.map((w) => [w.id, w.name])).toEqual([
    ["w1", "Renamed elsewhere"],
    ["w2", "Wallet 2"],
  ]);
  expect(after.settings.wallets[0].accounts.map((a) => a.index)).toEqual([
    0, 1,
  ]);
  expect(after.settings.wallets[1].accounts).toEqual([
    { index: 0, name: "Account 0", address: "kaspa:other" },
  ]);
  expect(errors).toEqual([]);
});

// Every wallet-settings write in the popup goes through an updater, so it
// re-reads the stored value under the lock instead of overwriting it with a
// render's snapshot.
test("no value-form setWalletSettings is left in the popup sources", () => {
  const offenders: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const file = join(dir, name);
      if (statSync(file).isDirectory()) walk(file);
      else if (/\.tsx?$/.test(name)) {
        const source = readFileSync(file, "utf8");
        // Any argument that is not an arrow/function updater or a named
        // updater function is a value write.
        for (const m of source.matchAll(
          /setWalletSettings\(\s*([^)\s][^\n]*)/g,
        ))
          if (!/^(async\s*)?\(|^[A-Za-z_$][\w$]*\s*\)/.test(m[1]))
            offenders.push(`${file}: ${m[0].trim()}`);
      }
    }
  };
  for (const dir of ["components", "hooks", "contexts"]) walk(dir);
  expect(offenders).toEqual([]);
});
