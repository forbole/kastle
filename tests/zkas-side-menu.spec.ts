import { expect, test, type Page } from "@playwright/test";
import { build } from "vite";
import http from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// The wallet switcher on Kaspa and on ZKas Mainnet. The harness in
// tests/zkas-side-menu renders the real SideMenu with the classic wallet,
// wallet header and account items under the real SettingsProvider. Stubbed:
// the popup client (the background boundary), the wallet and account
// managers, and the Kaspa balance hooks, which record every address they get.

let base: string;
let server: http.Server;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const outDir = path.join(tmpdir(), `kastle-zkas-side-menu-${process.pid}`);
  // vite.build sets NODE_ENV=production for this worker; React specs that
  // later run in the same worker need act(), so restore it.
  const nodeEnv = process.env.NODE_ENV;
  try {
    await build({
      configFile: path.resolve("tests/zkas-side-menu/vite.config.mjs"),
      build: { outDir },
    });
  } finally {
    if (nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = nodeEnv;
  }
  server = http.createServer((req, res) => {
    const p = path.resolve(
      outDir,
      "." + decodeURIComponent((req.url ?? "/").split("?")[0]),
    );
    if (!p.startsWith(outDir + path.sep) && p !== outDir) {
      res.writeHead(403).end();
      return;
    }
    const file =
      existsSync(p) && statSync(p).isFile()
        ? p
        : path.join(outDir, "index.html");
    res.writeHead(200, {
      "content-type":
        {
          ".js": "text/javascript",
          ".css": "text/css",
          ".woff2": "font/woff2",
        }[path.extname(file)] ?? "text/html",
    });
    res.end(readFileSync(file));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
test.afterAll(() => server?.close());

type Sm = { drop?: string; switchError?: string };

async function open(page: Page, query = "zkas=1", sm: Sm = {}) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript((seed) => {
    (window as unknown as { __sm: Sm }).__sm = seed;
  }, sm);
  await page.goto(`${base}/?${query}`);
  await expect(page.getByText("Wallets", { exact: true })).toBeVisible();
  return errors;
}

const win = <T>(page: Page, key: string) =>
  page.evaluate((k) => (window as unknown as Record<string, T>)[k], key);

const ellipsis = (a: string) => `${a.slice(0, 8)}...${a.slice(-5)}`;
// A wallet's classic group, by its name.
const walletGroup = (page: Page, name: string) =>
  page.locator(".hs-accordion-group", {
    has: page.getByText(name, { exact: true }),
  });
// An account row: its select button (avatar, name, value, address).
const accountRows = (page: Page, wallet: string) =>
  walletGroup(page, wallet).locator(".hs-accordion-content button.flex-grow");
const menuTexts = (scope: ReturnType<Page["locator"]>) =>
  scope
    .locator("[role=menu]")
    .evaluateAll((els) =>
      els.map((el) =>
        [...el.querySelectorAll("a, button")].map((i) => i.textContent?.trim()),
      ),
    );
// The account row's parts.
const avatar = (row: ReturnType<Page["locator"]>) => row.locator("span.size-9");
const value = (row: ReturnType<Page["locator"]>) =>
  row.locator("div.text-sm > span").nth(1);
const address = (row: ReturnType<Page["locator"]>) =>
  row.locator("span.text-xs");

const M1_ZERO = "zkas:qmnemoniczkaszero0000000";
const M1_ONE = "zkas:qmnemoniczkasone00000000";
const K1 = "zkas:qimportedkeyzkas0000000";
const SEED = "zkas:qseedaccountzero000000000";

test("on ZKas Mainnet the switcher is the classic wallet list: header menu, A0/A1 avatars, zkas: addresses, kebab, Create new account", async ({
  page,
}) => {
  const errors = await open(page);
  // Only wallets with a ZKas account, in the classic order: recovery phrase,
  // then imported keys and spending seeds. No passphrase wallet, no
  // seedless key, no Ledger.
  await expect(walletGroup(page, "Recovery phrase 1")).toBeVisible();
  await expect(walletGroup(page, "Imported key")).toBeVisible();
  await expect(walletGroup(page, "Spending seed")).toBeVisible();
  for (const name of ["Passphrase wallet", "Plain key", "Ledger"])
    await expect(page.getByText(name, { exact: true })).toHaveCount(0);
  await expect(page.getByText(/No ZKas wallets yet/)).toHaveCount(0);

  const m1 = walletGroup(page, "Recovery phrase 1");
  const rows = accountRows(page, "Recovery phrase 1");
  await expect(rows).toHaveCount(2);
  await expect(avatar(rows.nth(0))).toHaveText("A0");
  await expect(avatar(rows.nth(1))).toHaveText("A1");
  await expect(address(rows.nth(0))).toHaveText(ellipsis(M1_ZERO));
  await expect(address(rows.nth(1))).toHaveText(ellipsis(M1_ONE));
  await expect(m1).not.toContainText("kaspa:");
  // The wallet header menu, then each account's kebab, as on Kaspa.
  expect(await menuTexts(m1)).toEqual([
    ["Back up recovery phrase", "Manage accounts", "Remove this wallet"],
    ["Rename this Account"],
    ["Rename this Account"],
  ]);
  await expect(
    m1.getByRole("button", { name: "Create new account" }),
  ).toBeVisible();

  // An imported key backs up both secrets; a spending seed only its seed.
  // Neither adds accounts.
  const k1 = walletGroup(page, "Imported key");
  await expect(address(accountRows(page, "Imported key"))).toHaveText(
    ellipsis(K1),
  );
  expect(await menuTexts(k1)).toEqual([
    ["Remove this wallet"],
    [
      "Rename this Account",
      "Back up with private key",
      "Back up ZKas spending seed",
    ],
  ]);
  const s1 = walletGroup(page, "Spending seed");
  await expect(avatar(accountRows(page, "Spending seed"))).toHaveText("Sd");
  await expect(address(accountRows(page, "Spending seed"))).toHaveText(
    ellipsis(SEED),
  );
  expect(await menuTexts(s1)).toEqual([
    ["Remove this wallet"],
    ["Rename this Account", "Back up ZKas spending seed"],
  ]);
  for (const g of [k1, s1])
    await expect(g.getByText("Create new account")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the menu items work on ZKas Mainnet: backups, Manage accounts, Rename, Remove and Create new account", async ({
  page,
}) => {
  await open(page);
  const click = async (scope: ReturnType<Page["locator"]>, name: string) =>
    scope
      .getByText(name, { exact: true })
      .first()
      .evaluate((el) => (el as HTMLElement).click());
  await click(walletGroup(page, "Recovery phrase 1"), "Manage accounts");
  await click(walletGroup(page, "Spending seed"), "Back up ZKas spending seed");
  await click(walletGroup(page, "Imported key"), "Back up with private key");
  await click(walletGroup(page, "Imported key"), "Back up ZKas spending seed");
  expect(await win<string[]>(page, "__opened")).toEqual([
    "chrome-extension://kastle/popup.html#/manage-accounts/recovery-phrase/m1/manage",
    "chrome-extension://kastle/popup.html#/show-wallet-secret/s1/zkas-seed",
    "chrome-extension://kastle/popup.html#/show-wallet-secret/k1/private-key",
    "chrome-extension://kastle/popup.html#/show-wallet-secret/k1/zkas-seed",
  ]);
  await page.getByRole("button", { name: "Create new account" }).click();
  await expect.poll(() => win<string[]>(page, "__added")).toEqual(["m1/true"]);

  await click(walletGroup(page, "Spending seed"), "Rename this Account");
  await expect(page.getByTestId("landed")).toHaveText("/rename-account/s1/0");
  // The memory router has no Back: open the switcher again.
  await page.goto(`${base}/?zkas=1`);
  await click(walletGroup(page, "Spending seed"), "Remove this wallet");
  await expect(page.getByTestId("landed")).toHaveText("/remove-wallet/s1");
});

test("the selected account shows its ZKAS value in USD at the KAS price; other accounts none; hidden balances mask it", async ({
  page,
}) => {
  const errors = await open(page);
  const rows = accountRows(page, "Recovery phrase 1");
  // 12.345 ZKAS × $0.1.
  await expect(value(rows.nth(0))).toHaveText("$1.23");
  await expect(value(rows.nth(1))).toHaveText("");
  await expect(value(accountRows(page, "Spending seed"))).toHaveText("");
  expect(await win<string[]>(page, "__calls")).toEqual(
    expect.arrayContaining(["switch", "account", "state"]),
  );

  await page.goto(`${base}/?zkas=1&hidden=1`);
  await expect(value(accountRows(page, "Recovery phrase 1").nth(0))).toHaveText(
    "*****",
  );
  await expect(page.getByText("$1.23")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("on ZKas Mainnet no Kaspa balance hook gets a ZKas address, and the ZKas list gives them none", async ({
  page,
}) => {
  await open(page);
  await expect(accountRows(page, "Spending seed")).toHaveCount(1);
  await expect(value(accountRows(page, "Recovery phrase 1").nth(0))).toHaveText(
    "$1.23",
  );
  // Before settings load the switcher renders the Kaspa list for a moment
  // (kaspa: addresses only, as before); never a zkas: one.
  const seen = await win<string[]>(page, "__kaspaAddresses");
  expect(seen.filter((entry) => entry.includes("zkas:"))).toEqual([]);
  // Once the ZKas list is up, a re-render feeds the hooks no address at all.
  await page.evaluate(() => {
    (window as unknown as { __kaspaAddresses: string[] }).__kaspaAddresses = [];
  });
  // A settings write re-renders the whole list (hide, then show balances).
  for (const hideBalances of [true, false])
    await page.evaluate((hide) => {
      const w = window as unknown as {
        __write: (k: string, v: unknown) => void;
      };
      w.__write("local:settings", {
        networkId: "mainnet",
        currency: "USD",
        lockTimeout: 5,
        hideBalances: hide,
        preview: true,
        activeChain: "zkas",
        isLegacyEvmAddressEnabled: false,
        zkasDaemonUrls: { mainnet: "https://wallet.zkas.info/daemon" },
      });
    }, hideBalances);
  await expect(value(accountRows(page, "Recovery phrase 1").nth(0))).toHaveText(
    "$1.23",
  );
  expect(await win<string[]>(page, "__kaspaAddresses")).toEqual([]);
});

test("choosing an account rechecks it on ZKas Mainnet: an unavailable one is refused, an available one is selected", async ({
  page,
}) => {
  await open(page, "zkas=1", { drop: "k1/0" });
  await accountRows(page, "Imported key").click();
  await expect(page.getByRole("alert")).toHaveText(
    "This wallet is unavailable on ZKas Mainnet",
  );
  expect(await win<string[]>(page, "__selected")).toEqual([]);

  await accountRows(page, "Recovery phrase 1").nth(1).click();
  await expect(page.getByTestId("landed")).toHaveText("/dashboard");
  expect(await win<string[]>(page, "__selected")).toEqual(["m1/1"]);
});

test("a failed ZKas lookup shows its alert and no empty-list text", async ({
  page,
}) => {
  await open(page, "zkas=1", { switchError: "Unlock Kastle to use ZKas" });
  await expect(page.getByRole("alert")).toHaveText("Unlock Kastle to use ZKas");
  await expect(page.getByText(/No ZKas wallets yet/)).toHaveCount(0);
  await expect(page.locator(".hs-accordion-group")).toHaveCount(0);
});

test("on Kaspa the classic list stays: Kaspa addresses and values, no spending seed, no ZKas call", async ({
  page,
}) => {
  const errors = await open(page, "");
  for (const name of [
    "Recovery phrase 1",
    "Passphrase wallet",
    "Imported key",
    "Plain key",
    "Ledger",
  ])
    await expect(walletGroup(page, name)).toBeVisible();
  await expect(page.getByText("Spending seed", { exact: true })).toHaveCount(0);
  const rows = accountRows(page, "Recovery phrase 1");
  await expect(address(rows.nth(0))).toHaveText(
    ellipsis("kaspa:qmnemonicaccountzero00000"),
  );
  await expect(value(rows.nth(0))).toHaveText("$7.20");
  expect(await menuTexts(walletGroup(page, "Imported key"))).toEqual([
    ["Remove this wallet"],
    ["Rename this Account", "Back up with private key"],
  ]);
  await expect(page.getByText("Back up ZKas spending seed")).toHaveCount(0);
  expect(await win<string[]>(page, "__calls")).toEqual([]);
  expect(errors).toEqual([]);
});
