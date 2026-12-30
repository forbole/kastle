import { chromium, expect, test, type Page } from "@playwright/test";
import { build, stop } from "esbuild";
import { existsSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";

// Renders the real screens with only their outside boundaries stubbed, the
// same way zkas-daemon-bearer-discovery.spec.ts does.
async function bundle(entry: string, mocks: Record<string, string>) {
  const root = process.cwd();
  const result = await build({
    stdin: { contents: entry, resolveDir: root, loader: "tsx" },
    bundle: true,
    platform: "browser",
    format: "iife",
    jsx: "automatic",
    write: false,
    loader: { ".png": "dataurl" },
    plugins: [
      {
        name: "screen-boundaries",
        setup(plugin) {
          // Relative imports of a stubbed module are stubbed too.
          plugin.onResolve({ filter: /^\.\.?\// }, (args) => {
            if (!args.importer || args.importer.startsWith("screen-mock"))
              return undefined;
            const key = `@/${relative(root, resolve(dirname(args.importer), args.path))}`;
            return key in mocks
              ? { path: key, namespace: "screen-mock" }
              : undefined;
          });
          plugin.onResolve({ filter: /^@\// }, (args) => {
            const key = args.path.replace(/\.(tsx?|jsx?)$/, "");
            const mocked = Object.keys(mocks).find(
              (candidate) => candidate.replace(/\.(tsx?|jsx?)$/, "") === key,
            );
            if (mocked) return { path: mocked, namespace: "screen-mock" };
            const relative = args.path.slice(2);
            const found = [relative, `${relative}.ts`, `${relative}.tsx`].find(
              (candidate) => existsSync(resolve(root, candidate)),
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

async function open(page: Page, script: string) {
  await page.route("**/*", async (route) => {
    if (new URL(route.request().url()).pathname === "/app.js")
      await route.fulfill({ contentType: "text/javascript", body: script });
    else
      await route.fulfill({
        contentType: "text/html",
        body: '<div id="root"></div><script src="/app.js"></script>',
      });
  });
  await page.goto("https://dummy-hosted.invalid/");
}

const removeMocks: Record<string, string> = {
  "@/components/GeneralHeader":
    "export default function Header({title}){return <h1>{title}</h1>;}",
  "@/components/Toast":
    "export default {error(m){window.__events.push('toast:'+m)}, success(){}, info(){}};",
  "@/entrypoints/popup/router.tsx":
    "export const forceOnboarding=async()=>{window.__events.push('onboarding');};",
  "@/hooks/wallet/useWalletManager":
    "export default function useWalletManager(){return {walletSettings:window.__walletSettings,setWalletSettings:async()=>{}};}",
  "@/hooks/useKeyring":
    "export default function useKeyring(){return {removeWalletSecret:async({walletId})=>{window.__events.push('removeSecret:'+walletId);},keyringReset:async()=>{window.__events.push('reset');}};}",
  "@/contexts/WalletManagerContext": "export const defaultValue={wallets:[]};",
  "@/lib/wallet-settings-storage":
    "export const WALLET_SETTINGS_STORAGE_KEY='local:wallet-settings'; export const withWalletSettingsLock=async(fn)=>fn();",
  "@/lib/utils":
    "export const sendMessage=(method,data)=>window.__message(method,data);",
};

const removeEntry = `
  import {createRoot} from 'react-dom/client';
  import {createMemoryRouter, RouterProvider} from 'react-router-dom';
  import RemoveWallet from './components/screens/RemoveWallet';
  const router=createMemoryRouter([
    {path:'/remove-wallet/:walletId',element:<RemoveWallet/>},
    {path:'/dashboard',element:<p>Dashboard</p>},
  ],{initialEntries:['/remove-wallet/wallet-1']});
  createRoot(document.getElementById('root')).render(<RouterProvider router={router}/>);
`;

async function removeWithReply(reply: unknown) {
  const script = await bundle(removeEntry, removeMocks);
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.KASTLE_TEST_CHROMIUM_EXECUTABLE,
  });
  const page = await browser.newPage();
  page.on("pageerror", (error) => console.error("Remove page error", error));
  await page.exposeFunction(
    "__messageReply",
    async (method: string, data: unknown) => ({ method, data, reply }),
  );
  await page.addInitScript(() => {
    const wallets = [
      { id: "wallet-1", type: "mnemonic", accounts: [{ index: 0 }] },
      { id: "wallet-2", type: "mnemonic", accounts: [{ index: 0 }] },
    ];
    const store = new Map<string, unknown>([
      [
        "local:wallet-settings",
        { wallets, selectedWalletId: "wallet-1", selectedAccountIndex: 0 },
      ],
    ]);
    Object.assign(window, {
      __events: [] as string[],
      __walletSettings: { wallets },
      storage: {
        getItem: async (key: string) => store.get(key) ?? null,
        setItem: async (key: string, value: unknown) => {
          (window as unknown as { __events: string[] }).__events.push(
            "metadata",
          );
          store.set(key, value);
        },
      },
      __message: async (method: string, data: unknown) => {
        const self = window as unknown as {
          __events: string[];
          __messageReply: (
            m: string,
            d: unknown,
          ) => Promise<{ data: { walletId: string }; reply: unknown }>;
        };
        const { data: sent, reply } = await self.__messageReply(method, data);
        self.__events.push(`${method}:${sent.walletId}`);
        return reply;
      },
    });
  });
  await open(page, script);
  await page.getByLabel("I want to remove my wallet").check();
  await page.getByRole("button", { name: "Remove wallet" }).click();
  return { browser, page };
}

const events = (page: Page) =>
  page.evaluate(() => (window as unknown as { __events: string[] }).__events);

test("remove wallet asks the daemon to delete before the secret is cleared", async () => {
  const { browser, page } = await removeWithReply({
    results: [
      { daemonUrl: "https://wallet.zkas.info/daemon", outcome: "deleted" },
    ],
  });
  try {
    await expect(page.getByText("Dashboard")).toBeVisible();
    expect(await events(page)).toEqual([
      "ZKAS_DAEMON_FORGET_WALLET:wallet-1",
      "metadata",
      "removeSecret:wallet-1",
    ]);
  } finally {
    await browser.close();
  }
});

test("a rate-limited delete still removes the wallet and says to wait", async () => {
  const { browser, page } = await removeWithReply({
    results: [
      {
        daemonUrl: "https://wallet.zkas.info/daemon",
        outcome: "rate-limited",
        message:
          "The ZKas wallet service is limiting requests from your network. Wait about a minute, then try again.",
      },
    ],
  });
  try {
    const alert = page.getByRole("alert").filter({ hasText: "viewing key" });
    await expect(alert).toContainText(
      "The wallet was removed from Kastle, but its viewing key could not be deleted from this ZKas wallet service:",
    );
    await expect(alert).toContainText(
      "https://wallet.zkas.info/daemon: The ZKas wallet service is limiting requests from your network. Wait about a minute, then try again.",
    );
    expect(await events(page)).toEqual([
      "ZKAS_DAEMON_FORGET_WALLET:wallet-1",
      "metadata",
      "removeSecret:wallet-1",
    ]);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("Dashboard")).toBeVisible();
  } finally {
    await browser.close();
  }
});

test("a failed delete request is reported and does not block removal", async () => {
  const { browser, page } = await removeWithReply({
    error: "Kastle was locked while removing the wallet",
  });
  try {
    await expect(
      page.getByRole("alert").filter({ hasText: "viewing key" }),
    ).toContainText(
      "Kastle could not ask the ZKas wallet service to delete this wallet's viewing key (Kastle was locked while removing the wallet).",
    );
    expect(await events(page)).toContain("removeSecret:wallet-1");
  } finally {
    await browser.close();
  }
});

test("ZKas settings defaults to the hosted daemon, states its terms, and saves a /daemon base", async () => {
  const script = await bundle(
    `
      import {createRoot} from 'react-dom/client';
      import {createMemoryRouter, RouterProvider} from 'react-router-dom';
      import ZKasSettings from './components/screens/zkas/ZKasSettings';
      const router=createMemoryRouter([
        {path:'/zkas/settings',element:<ZKasSettings/>},
        {path:'/settings',element:<p>Settings page</p>},
      ],{initialEntries:['/zkas/settings']});
      createRoot(document.getElementById('root')).render(<RouterProvider router={router}/>);
    `,
    {
      "@/components/GeneralHeader":
        "export default function Header(){return null;}",
      "@/hooks/useSettings":
        "export const useSettings=()=>[window.__settings,null,false];",
      "@/hooks/useStorageState":
        "export default function useStorageState(key){return key.includes('connections') ? [{},null,false] : [true,null,false];}",
      "@/hooks/useSwitchNetwork":
        "export default function useSwitchNetwork(){return {switchZKasNetwork:async(url,options)=>{window.__saved.push(url, options.sources.daemonUrl); return false;}};}",
      "@/hooks/wallet/useWalletManager":
        "export default function useWalletManager(){return {walletSettings:{selectedWalletId:undefined,selectedAccountIndex:undefined},refreshKaspaAddresses:async()=>{}};}",
      "@/lib/zkas/popup-client":
        "export const getZKasDaemonBirthday=async()=>0; export const getSelectedZKasAddress=async()=>null; export const registerSelectedZKasWallet=async()=>{};",
      "@/lib/zkas/connection":
        "export const ZKAS_CONNECTIONS_KEY='local:connections';",
      "@/contexts/SettingsContext":
        "export const SETTINGS_KEY='local:settings';",
      "@/contexts/WalletManagerContext":
        "export const WALLET_SETTINGS='local:wallet-settings';",
      "@/lib/wallet-settings-storage":
        "export const withWalletSettingsLock=async(fn)=>fn();",
      "@/lib/utils":
        "export const sendMessage=async(method)=>method==='ZKAS_HISTORY_GRANTS_LIST'?{account:{walletId:'',accountIndex:0,address0:'',network:'mainnet'},records:[]}:{records:[]};",
    },
  );
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.KASTLE_TEST_CHROMIUM_EXECUTABLE,
  });
  try {
    const page = await browser.newPage();
    page.on("pageerror", (error) =>
      console.error("Settings page error", error),
    );
    await page.addInitScript(() => {
      const settings = { preview: true, networkId: "mainnet" };
      Object.assign(window, {
        __settings: settings,
        __saved: [] as unknown[],
        __origins: [] as unknown[],
        storage: {
          getItem: async (key: string) =>
            key === "local:settings"
              ? settings
              : key === "local:wallet-settings"
                ? { wallets: [] }
                : null,
        },
        browser: {
          permissions: {
            request: async ({ origins }: { origins: string[] }) => {
              (window as unknown as { __origins: unknown[] }).__origins.push(
                ...origins,
              );
              return true;
            },
          },
        },
      });
    });
    await open(page, script);
    await expect(
      page.getByRole("button", { name: /^Hosted by wallet\.zkas\.info/ }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByText("Wallet service: https://wallet.zkas.info/daemon"),
    ).toBeVisible();
    // The terms sit folded under the hosted option: one press opens them.
    const terms = page.getByRole("button", { name: "Hosted service terms" });
    await expect(terms).toHaveAttribute("aria-expanded", "false");
    await terms.click();
    await expect(
      page
        .getByRole("list", { name: "Hosted service terms" })
        .getByRole("listitem"),
    ).toHaveText([
      "wallet.zkas.info keeps this wallet’s viewing key until you remove the wallet from Kastle.",
      "The service can see this wallet’s balance and history, but it cannot spend: the spending key never leaves Kastle.",
      "Service logs are kept for 5 days and contain no IP address, wallet address, amount or memo.",
      "Removing the wallet from Kastle deletes its viewing key from wallet.zkas.info.",
      "Wallet registrations and removals count against a limit of 6 per minute per IP address, shared by every wallet on that connection and by anyone else behind the same address. Over Tor the limit is 60 per minute, shared by all Tor users.",
    ]);
    // The rate-limit bullet states what the hosted service enforces.
    const limitText = await page
      .getByRole("list", { name: "Hosted service terms" })
      .getByRole("listitem")
      .last()
      .textContent();
    expect(limitText).toContain("6 per minute");
    expect(limitText).toContain("per IP");
    expect(limitText).toContain("removals");
    expect(limitText).toContain("anyone else behind the same address");
    expect(limitText).toContain("Over Tor the limit is 60 per minute");
    expect(limitText).not.toContain("lower");
    // The experimental wording is unchanged.
    await expect(
      page.getByText(
        "Kastle keeps the spending key and signs payments locally.",
        { exact: false },
      ),
    ).toBeVisible();

    // Your own service opens the Advanced settings sheet; closing it shows
    // it selected without the hosted terms.
    const ownService = page.getByRole("button", { name: /^Your own service/ });
    await ownService.click();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect(ownService).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("Wallet service: Not set")).toBeVisible();
    await expect(
      page.getByRole("list", { name: "Hosted service terms" }),
    ).toHaveCount(0);
    await expect(page.getByText(/6 per minute/)).toHaveCount(0);
    await expect(page.getByText(/60 per minute/)).toHaveCount(0);
    await expect(page.getByText(/Over Tor/)).toHaveCount(0);
    await ownService.click();
    await expect(page.getByLabel("Wallet service URL")).toHaveValue("");

    // A pasted trailing slash on the hosted base saves as the canonical base.
    await page
      .getByLabel("Wallet service URL")
      .fill("https://wallet.zkas.info/daemon/");
    await page
      .getByRole("button", { name: "Share viewing key and connect" })
      .click();
    // Daemon settings live in Settings: Save returns there.
    await expect(page.getByText("Settings page")).toBeVisible();
    expect(
      await page.evaluate(
        () => (window as unknown as { __saved: unknown[] }).__saved,
      ),
    ).toEqual([
      "https://wallet.zkas.info/daemon",
      "https://wallet.zkas.info/daemon",
    ]);
    expect(
      await page.evaluate(
        () => (window as unknown as { __origins: unknown[] }).__origins,
      ),
    ).toContain("https://wallet.zkas.info/*");
  } finally {
    await browser.close();
  }
});
