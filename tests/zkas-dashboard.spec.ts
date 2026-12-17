import { expect, test, type Page } from "@playwright/test";
import { build } from "vite";
import http from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { formatZkasAmount } from "@/lib/zkas/amount";

// One dashboard for Kaspa and ZKas Mainnet. The harness in tests/zkas-dashboard
// renders the real WalletDashboard, Dashboard, DashboardFrame, asset list,
// tabs, bottom nav, addresses menu, search and ZKAS detail under the real
// SettingsProvider, over a storage stub that deep-clones as extension storage
// does. Stubbed: the popup client (the background boundary), the wallet
// manager, keyring, RPC state and every Kaspa data hook, each of which records
// the address it receives.

let base: string;
let server: http.Server;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const outDir = path.join(tmpdir(), `kastle-zkas-dashboard-${process.pid}`);
  // vite.build sets NODE_ENV=production for this worker; React specs that
  // later run in the same worker need act(), so restore it.
  const nodeEnv = process.env.NODE_ENV;
  try {
    await build({
      configFile: path.resolve("tests/zkas-dashboard/vite.config.mjs"),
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

type Zk = {
  account?: Record<string, unknown> | null;
  accountError?: string;
  record?: Record<string, unknown> | null;
  state?: { balanceSompi: string; synced: boolean; missingHistory: boolean };
  holdState?: boolean;
  history?: Record<string, unknown>;
  historyError?: string;
};

const SOMPI = "1234500000";
const BALANCE = formatZkasAmount(BigInt(SOMPI));
// ZKAS is pegged 1:1 to KAS: 12.345 ZKAS at the stub's $0.1 (a day ago $0.08).
const FIAT = "$1.23";
const SEED_ADDRESS = "zkas:qseedaccount0000";
const ZKAS_ONLY = "This wallet holds ZKAS only.";

// query: the harness knobs (tests/zkas-dashboard/stubs.tsx).
async function open(page: Page, query = "zkas=1", zk: Zk = {}) {
  const errors: string[] = [];
  const requests: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => requests.push(r.url()));
  await page.addInitScript((seed) => {
    (window as unknown as { __zk: Zk }).__zk = seed;
  }, zk);
  await page.goto(`${base}/?${query}`);
  return { errors, requests };
}

const win = <T>(page: Page, key: string) =>
  page.evaluate((k) => (window as unknown as Record<string, T>)[k], key);
const calls = (page: Page) => win<string[]>(page, "__calls");
const kaspaAddresses = (page: Page) => win<string[]>(page, "__kaspaAddresses");
const mounted = (page: Page) => win<string[]>(page, "__mounted");
const writeSettings = (page: Page, patch: Record<string, unknown>) =>
  page.evaluate((p) => {
    const w = window as unknown as {
      __store: (k: string) => Record<string, unknown>;
      __write: (k: string, v: unknown) => void;
    };
    w.__write("local:settings", { ...w.__store("local:settings"), ...p });
  }, patch);
const ZKAS = { preview: true, activeChain: "zkas", networkId: "mainnet" };
const KASPA = { activeChain: "kaspa", networkId: "mainnet" };

const headline = (page: Page) => page.locator("span.text-4xl");
const status = (page: Page) => page.getByTestId("zkas-status");
// No manual Refresh on the dashboard, as elsewhere in the extension.
const refresh = (page: Page) =>
  page.getByRole("button", { name: "Refresh", exact: true });
const row = (page: Page) => page.getByTestId("zkas-row");
// The row's parts: price under the ticker, amount and holding value.
const rowPrice = (page: Page) =>
  row(page).locator('[data-part="ticker"] + span');
const rowAmount = (page: Page) =>
  row(page).locator('[data-part="balance"] > span').first();
const rowFiat = (page: Page) =>
  row(page).locator('[data-part="balance"] > span').nth(1);
// The 24h performance line, as on Kaspa.
const performance = (page: Page) =>
  page.locator('[data-tooltip-id="performance"]');
const action = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
// The frame's eye toggle (classic markup, unlabelled).
const eye = (page: Page) => page.locator("button.mx-auto.p-4");
// Right half of the account chip: copy icon and chevron.
const chip = (page: Page) => page.locator("div.rounded-r-lg");
const banner = (page: Page, text: string) =>
  page.getByText(text, { exact: true });
const gear = (page: Page) =>
  page.getByRole("button", { name: "Manage Assets" });
// A search result: its name, then "Asset".
const zkasResult = (page: Page) =>
  page.getByRole("button", { name: /^ZKAS\b/ });
const landed = (page: Page) => page.getByTestId("landed");
const navButton = (page: Page, label: string) =>
  page.locator(
    `button[aria-label="${label}"], button[aria-label^="${label}. "]`,
  );

// The ZKAS detail page: the shared History | Token info tabs.
const detail = (page: Page) =>
  page.getByRole("tablist", { name: "Asset details" });
const sendZkas = (page: Page) =>
  page.getByRole("button", { name: "Send ZKAS", exact: true });

// Labels of the action row and of the tab row, in order.
const actionLabels = (page: Page) =>
  page
    .locator("div.justify-center.gap-5 > *:not([role=tooltip])")
    .evaluateAll((els) =>
      els.map((el) => el.textContent?.trim()).filter(Boolean),
    );
const tabLabels = (page: Page) =>
  page
    .locator("span.cursor-pointer.border-b-2")
    .evaluateAll((els) => els.map((el) => el.textContent));
const tab = (page: Page, name: string) =>
  page.locator("span.cursor-pointer.border-b-2", { hasText: name });

// Deploy and Mint: the classic div, its tooltip attributes and opacity.
const kaspaAction = (page: Page, label: string) =>
  page.locator("div.cursor-pointer.flex-col", { hasText: label });

test("a synced account shows its shielded balance in fiat on the classic chrome, with the 24h line and the ZKAS row priced", async ({
  page,
}) => {
  const { errors } = await open(page);
  // Final: the status is for screen readers only, as the mainnet subline
  // shows only the performance.
  await expect(status(page)).toHaveText("Shielded balance synced");
  await expect(status(page)).toHaveClass("sr-only");
  await expect(headline(page)).toHaveText(FIAT);
  // 24h: 12.345 × (0.1 − 0.08) = $0.2469, 20.00% of $1.2345.
  await expect(performance(page)).toHaveCount(1);
  await expect(performance(page)).toContainText("+ $0.25");
  await expect(performance(page)).toContainText("+20.00%");
  // The row: price under the ticker, the amount and its value.
  await expect(rowPrice(page)).toHaveText("$0.1");
  await expect(rowAmount(page)).toHaveText(BALANCE);
  await expect(rowFiat(page)).toHaveText(`≈ ${FIAT}`);
  // Header: chip with copy/chevron, Search assets, settings and lock.
  await expect(chip(page)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Search assets" }),
  ).toBeVisible();
  await expect(
    page.locator("button:not([aria-label]):has(svg.lucide-settings)"),
  ).toHaveCount(1);
  await expect(page.locator("button:has(svg.lucide-lock)")).toHaveCount(1);
  // The ZKas banner, in the testnet banner's style; no testnet banner.
  await expect(banner(page, "ZKas Mainnet · Experimental")).toBeVisible();
  await expect(banner(page, "You’re in testnet mode")).toHaveCount(0);
  // The value comes from the KAS price only: no Kaspa portfolio hook.
  expect(await mounted(page)).toEqual([]);
  // Actions, tabs and the bottom nav are the classic ones.
  expect(await actionLabels(page)).toEqual([
    "Send",
    "Receive",
    "Deploy",
    "Mint",
  ]);
  expect(await tabLabels(page)).toEqual(["Assets", "NFT", "Names", "Text"]);
  await expect(gear(page)).toBeVisible();
  for (const label of ["Home", "Swap", "Bridge"])
    await expect(navButton(page, label)).toHaveAttribute("aria-label", label);
  await expect(action(page, "Send")).toBeEnabled();
  await expect(action(page, "Receive")).toBeEnabled();
  await expect(refresh(page)).toHaveCount(0);
  // The gear is on Assets only.
  for (const name of ["NFT", "Names", "Text"]) {
    await tab(page, name).click();
    await expect(gear(page)).toHaveCount(0);
  }
  await tab(page, "Assets").click();
  await expect(gear(page)).toBeVisible();
  // The dashboard never asks for history.
  expect(await calls(page)).toEqual(["account", "record", "state"]);
  expect(errors).toEqual([]);
});

test("the ZKAS value follows the display currency on the headline and the row", async ({
  page,
}) => {
  const { errors } = await open(page, "zkas=1&eur=1");
  // $1.2345 at 0.5 EUR per USD.
  await expect(headline(page)).toHaveText("€0.62");
  await expect(rowPrice(page)).toHaveText("€0.05");
  await expect(rowFiat(page)).toHaveText("≈ €0.62");
  await page.goto(`${base}/?zkas=1&eur=1&hidden=1`);
  await expect(headline(page)).toHaveText("€*****");
  await expect(rowFiat(page)).toHaveText("≈ €*****");
  expect(errors).toEqual([]);
});

test("the ZKas banner and the testnet banner share one style", async ({
  page,
}) => {
  await open(page);
  const zkas = await banner(page, "ZKas Mainnet · Experimental").getAttribute(
    "class",
  );
  await page.goto(`${base}/?testnet=1`);
  await expect(banner(page, "You’re in testnet mode")).toHaveAttribute(
    "class",
    zkas!,
  );
});

test("Send, Receive and the ZKAS row open their screens; the detail goes back to the dashboard", async ({
  page,
}) => {
  const { errors } = await open(page);
  await expect(action(page, "Send")).toBeEnabled();

  await action(page, "Send").click();
  await expect(landed(page)).toHaveText("/zkas/send");
  await page.getByRole("button", { name: "Go back" }).click();

  await action(page, "Receive").click();
  await expect(landed(page)).toHaveText("/receive/zkas");
  await page.getByRole("button", { name: "Go back" }).click();

  // ZKAS is the first row, KAS follows.
  await expect(row(page)).toBeVisible();
  const order = await page.evaluate(() => {
    const zkas = document.querySelector('[data-testid="zkas-row"]')!;
    const kas = document.querySelector('[data-testid="kas-row"]')!;
    return !!(
      zkas.compareDocumentPosition(kas) & Node.DOCUMENT_POSITION_FOLLOWING
    );
  });
  expect(order).toBe(true);
  expect(await row(page).evaluate((el) => el.tagName)).toBe("BUTTON");
  await expect(row(page).locator('[data-part="ticker"]')).toHaveText("ZKAS");
  await expect(rowAmount(page)).toHaveText(BALANCE);

  await row(page).click();
  await expect(detail(page)).toBeVisible();
  // The detail asks for history; the dashboard did not.
  await expect
    .poll(async () => (await calls(page)).filter((c) => c === "history"))
    .toEqual(["history"]);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(row(page)).toBeVisible();
  await expect(action(page, "Send")).toBeVisible();
  expect(errors).toEqual([]);
});

test("search from the ZKas dashboard finds ZKAS and opens its detail; from Kaspa it does not", async ({
  page,
}) => {
  const { errors } = await open(page);
  await page.getByRole("button", { name: "Search assets" }).click();
  await page.getByRole("textbox").fill("zkas");
  await zkasResult(page).click();
  await expect(detail(page)).toBeVisible();

  await page.goto(`${base}/?connected=1`);
  await page.getByRole("button", { name: "Search assets" }).click();
  await page.getByRole("textbox").fill("zkas");
  await expect(page.getByText(/No result/i).first()).toBeVisible();
  await expect(zkasResult(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("hidden balances mask the headline and the row; the eye shows them", async ({
  page,
}) => {
  const { errors } = await open(page, "zkas=1&hidden=1");
  await expect(status(page)).toHaveText("Shielded balance synced");
  await expect(headline(page)).toHaveText("$*****");
  await expect(performance(page)).toHaveCount(0);
  await expect(rowAmount(page)).toHaveText("*****");
  await expect(rowFiat(page)).toHaveText("≈ $*****");
  await expect(row(page)).not.toContainText(BALANCE);
  await expect(row(page)).not.toContainText(FIAT);

  await eye(page).click();
  await expect(headline(page)).toHaveText(FIAT);
  await expect(performance(page)).toHaveCount(1);
  await expect(rowAmount(page)).toHaveText(BALANCE);
  await expect(rowFiat(page)).toHaveText(`≈ ${FIAT}`);
  expect(
    await page.evaluate(() =>
      (window as unknown as { __store: (k: string) => unknown }).__store(
        "local:settings",
      ),
    ),
  ).toMatchObject({ hideBalances: false });

  await eye(page).click();
  await expect(headline(page)).toHaveText("$*****");
  // The toggle writes settings, a fresh object each time: no reload.
  await page.waitForTimeout(500);
  await expect(status(page)).toHaveText("Shielded balance synced");
  expect(await calls(page)).toEqual(["account", "record", "state"]);
  expect(errors).toEqual([]);
});

test("while syncing, Send waits, Receive works, the message shows and there is no Refresh", async ({
  page,
}) => {
  const { errors } = await open(page, "zkas=1", {
    state: { balanceSompi: SOMPI, synced: false, missingHistory: false },
  });
  await expect(status(page)).toHaveText(
    "ZKas is still syncing. Balance is not final.",
  );
  // Not final: the status stays visible, under the 24h line.
  await expect(status(page)).toHaveClass("text-daintree-400");
  await expect(headline(page)).toHaveText(FIAT);
  await expect(performance(page)).toHaveCount(1);
  await expect(action(page, "Send")).toBeDisabled();
  await expect(action(page, "Receive")).toBeEnabled();
  await expect(refresh(page)).toHaveCount(0);
  expect((await calls(page)).filter((c) => c === "state")).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("the state reloads when the dashboard opens again, with no timer", async ({
  page,
}) => {
  // A fake clock: a minute can pass in the page at once, so a timer of any
  // period up to a minute would reload the state.
  await page.clock.install();
  const { errors } = await open(page, "zkas=1", {
    state: { balanceSompi: SOMPI, synced: false, missingHistory: false },
  });
  const states = async () =>
    (await calls(page)).filter((c) => c === "state").length;
  await expect(status(page)).toHaveText(
    "ZKas is still syncing. Balance is not final.",
  );
  // No polling while the dashboard stays open: a minute passes, no reload.
  await page.clock.runFor(60_000);
  expect(await states()).toBe(1);
  await expect(status(page)).toHaveText(
    "ZKas is still syncing. Balance is not final.",
  );
  // Leave (Receive) and come back: the dashboard mounts again and reloads.
  await action(page, "Receive").click();
  await expect(landed(page)).toHaveText("/receive/zkas");
  await page.getByRole("button", { name: "Go back" }).click();
  await expect.poll(states).toBe(2);
  // The reloaded state renders: the syncing text, not the loading one.
  await expect(status(page)).toHaveText(
    "ZKas is still syncing. Balance is not final.",
  );
  await expect(refresh(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("while the state loads, Send and Receive pulse; there is no Refresh", async ({
  page,
}) => {
  const { errors } = await open(page, "zkas=1", {
    state: { balanceSompi: SOMPI, synced: false, missingHistory: false },
    holdState: true,
  });
  const pulse = (name: string) => action(page, name).locator("> div");
  const release = () =>
    page.evaluate(() =>
      (window as unknown as { __releaseState: () => void }).__releaseState(),
    );
  await expect.poll(() => calls(page)).toEqual(["account", "record", "state"]);
  await expect(refresh(page)).toHaveCount(0);
  for (const name of ["Send", "Receive"])
    await expect(pulse(name)).toHaveClass(/animate-pulse/);

  await release();
  await expect(status(page)).toHaveText(
    "ZKas is still syncing. Balance is not final.",
  );
  await expect(refresh(page)).toHaveCount(0);
  for (const name of ["Send", "Receive"])
    await expect(pulse(name)).not.toHaveClass(/animate-pulse/);
  expect(errors).toEqual([]);
});

test("an unresolved payment blocks Send and Review opens the recovery on the detail", async ({
  page,
}) => {
  const { errors } = await open(page, "zkas=1", {
    record: {
      status: "submitting",
      txid: "ab".repeat(32),
      selection: { walletId: "w1", accountIndex: 0, network: "mainnet" },
    },
  });
  await expect(status(page)).toHaveText("Shielded balance synced");
  await expect(action(page, "Send")).toBeDisabled();
  await expect(
    page.getByText("A previous ZKas payment needs review before another send."),
  ).toBeVisible();

  await page.getByRole("button", { name: "Review" }).click();
  await expect(
    page.getByRole("button", { name: "I checked history; clear warning" }),
  ).toBeVisible();
  await expect(page.getByRole("alert").first()).toContainText(
    "possibly being submitted",
  );
  expect(errors).toEqual([]);
});

test("a payment record error without a record shows its text", async ({
  page,
}) => {
  await open(page, "zkas=1", {
    record: {
      status: "submitting",
      txid: "ab".repeat(32),
      selection: { walletId: "other", accountIndex: 0, network: "mainnet" },
    },
  });
  await expect(
    page.getByText("Selected ZKas account changed. Reopen Kastle."),
  ).toBeVisible();
  await expect(action(page, "Send")).toBeDisabled();
});

// Daemon history as getZKasHistory returns it (already parsed).
const TX_SENT = "aa".repeat(32);
const TX_RECEIVED = "bb".repeat(32);
const TX_PENDING = "cc".repeat(32);
const HISTORY = {
  recoverableHistory: true,
  total: 2,
  rows: [
    {
      kind: "sent",
      txid: TX_SENT,
      amountSompi: 150000000,
      amountSompiExact: "150000000",
      amountKind: "paid",
      feeSompi: 10000,
      feeSompiExact: "10000",
      feeKnown: true,
      timestamp: Date.UTC(2026, 10, 12, 11, 4),
      daaScore: 123456,
      recipient: "zkas:qrecipient00000000",
      memo: "lunch",
    },
    {
      kind: "received",
      txid: TX_RECEIVED,
      amountSompi: 200000000,
      amountSompiExact: "200000000",
      timestamp: Date.UTC(2026, 10, 11, 9, 30),
      recipient: "zkas:qshieldedaddress0000",
    },
  ],
  pendingOutgoing: [
    { txid: TX_PENDING, amountSompi: 50000000, amountSompiExact: "50000000" },
  ],
};

async function openDetail(page: Page, query = "zkas=1", zk: Zk = {}) {
  const opened = await open(page, query, zk);
  await row(page).click();
  await expect(detail(page)).toBeVisible();
  return opened;
}

test("the ZKAS detail is the shared asset page: History and Token info tabs, Send pinned", async ({
  page,
}) => {
  const { errors } = await openDetail(page, "zkas=1", { history: HISTORY });
  await expect(detail(page).getByRole("tab")).toHaveText([
    "History",
    "Token info",
  ]);
  await expect(
    detail(page).getByRole("tab", { name: "History" }),
  ).toHaveAttribute("aria-selected", "true");

  await detail(page).getByRole("tab", { name: "Token info" }).click();
  const info = page.getByRole("tabpanel");
  await expect(info.getByText("Token Info", { exact: true })).toBeVisible();
  await expect(info.getByText("ZKas Mainnet", { exact: true })).toBeVisible();
  await expect(
    info.getByText(`${BALANCE} ZKAS`, { exact: true }),
  ).toBeVisible();
  // Price and Value rows as other tokens: ZKAS at the KAS price.
  await expect(info.getByText("$0.1", { exact: true })).toBeVisible();
  await expect(info.getByText(FIAT, { exact: true })).toBeVisible();

  await sendZkas(page).click();
  await expect(landed(page)).toHaveText("/zkas/send");
  expect(errors).toEqual([]);
});

test("ZKas history uses the shared rows and detail sheet", async ({ page }) => {
  // The popup's own viewport: the sheet is fixed to it.
  await page.setViewportSize({ width: 375, height: 600 });
  const { errors } = await openDetail(page, "zkas=1", { history: HISTORY });
  const panel = page.getByRole("tabpanel");
  // Shared designed rows: one button per entry, amount in its titled span.
  const rows = panel.locator("button:has(span[title])");
  await expect(rows).toHaveCount(3);
  await expect(panel.locator("span[title]")).toHaveText([
    "≈ -0.5 ZKAS",
    "-1.5 ZKAS",
    "+2 ZKAS",
  ]);
  // Fiat as KAS rows: ZKAS at the KAS price (stub $0.1).
  for (const fiat of ["≈ $0.050 USD", "≈ $0.150 USD", "≈ $0.200 USD"])
    await expect(panel.getByText(fiat, { exact: true })).toBeVisible();
  await expect(panel.getByText("Received", { exact: true })).toBeVisible();

  await rows.nth(1).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText("≈ $0.150 USD");
  await expect(sheet).toContainText("Amount reported as");
  await expect(sheet).toContainText("Total paid");
  await expect(sheet).toContainText("0.0001 ZKAS");
  await expect(sheet).toContainText("DAA score");
  await expect(sheet).toContainText("123456");
  await expect(sheet).toContainText("lunch");
  // The whole transaction ID, wrapped inside the popup (the TX ID line above
  // it is shortened).
  const txid = sheet.getByText(TX_SENT, { exact: true });
  await expect(txid).toBeVisible();
  await expect(txid.locator("xpath=preceding-sibling::span[1]")).toHaveText(
    "Transaction ID",
  );
  const box = await txid.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      right: r.left >= 0 && r.right <= window.innerWidth,
      overflow: el.scrollWidth - el.clientWidth,
    };
  });
  expect(box).toEqual({ right: true, overflow: 0 });
  expect(errors).toEqual([]);
});

test("with balances hidden, ZKas history amounts and fees are unavailable", async ({
  page,
}) => {
  const { errors } = await openDetail(page, "zkas=1&hidden=1", {
    history: HISTORY,
  });
  const panel = page.getByRole("tabpanel");
  await expect(panel.locator("button")).toHaveCount(3);
  await expect(panel.locator("span[title]")).toHaveCount(0);
  await expect(panel).not.toContainText("ZKAS");
  await expect(panel).not.toContainText("USD");
  await panel.locator("button").nth(1).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("DAA score");
  await expect(sheet).not.toContainText("$");
  await expect(sheet).not.toContainText("0.0001");
  await expect(sheet).not.toContainText("1.5");
  expect(errors).toEqual([]);
});

// As KAS: Send is always on the detail; the send screen gives the reason while
// it cannot send (tests/zkas-send.spec.ts).
for (const c of [
  {
    name: "at a zero balance",
    zk: { state: { balanceSompi: "0", synced: true, missingHistory: false } },
  },
  {
    name: "while syncing",
    zk: {
      state: { balanceSompi: SOMPI, synced: false, missingHistory: false },
    },
  },
  {
    name: "with an unresolved payment",
    zk: {
      record: {
        status: "submitting",
        txid: "ab".repeat(32),
        selection: { walletId: "w1", accountIndex: 0, network: "mainnet" },
      },
    },
  },
  { name: "while the state loads", zk: { holdState: true } },
]) {
  test(`the ZKAS detail shows Send ${c.name} and it opens ZKas send`, async ({
    page,
  }) => {
    const { errors } = await openDetail(page, "zkas=1", c.zk);
    await expect(sendZkas(page)).toBeVisible();
    await sendZkas(page).click();
    await expect(landed(page)).toHaveText("/zkas/send");
    expect(errors).toEqual([]);
  });
}

const SUBMITTING = {
  status: "submitting",
  txid: "ab".repeat(32),
  selection: { walletId: "w1", accountIndex: 0, network: "mainnet" },
};

for (const c of [
  { name: "unsupported (404)", historyError: "ZKas daemon returned HTTP 404" },
  { name: "failing to load", historyError: "Daemon unreachable" },
]) {
  test(`with ZKas history ${c.name}, the payment notice still names its possible transaction`, async ({
    page,
  }) => {
    const { errors } = await openDetail(page, "zkas=1", {
      record: SUBMITTING,
      historyError: c.historyError,
    });
    const notice = page.getByRole("alert").first();
    await expect(notice).toContainText(
      `Possible transaction ID: ${"ab".repeat(32)}.`,
    );
    await expect(notice).toContainText(
      "ZKas history is unavailable: check this transaction before another send.",
    );
    await expect(notice).not.toContainText("row below");
    const text = notice.locator("span").first();
    expect(
      await text.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const popup = document.getElementById("popup")!.getBoundingClientRect();
        return (
          r.left >= popup.left &&
          r.right <= popup.right &&
          el.scrollWidth <= el.clientWidth
        );
      }),
    ).toBe(true);
    expect(errors).toEqual([]);
  });
}

test("with ZKas history listed, the payment notice names its transaction and points at its row", async ({
  page,
}) => {
  await openDetail(page, "zkas=1", { record: SUBMITTING, history: HISTORY });
  const notice = page.getByRole("alert").first();
  await expect(notice).toContainText(
    `Possible transaction ID: ${"ab".repeat(32)}. Check its row below before another send.`,
  );
});

test("the ZKAS detail has no daemon settings link", async ({ page }) => {
  const { errors } = await openDetail(page, "zkas=1", { history: HISTORY });
  for (const name of ["History", "Token info"]) {
    await detail(page).getByRole("tab", { name }).click();
    await expect(
      page.getByRole("button", { name: /Configure ZKas daemon/ }),
    ).toHaveCount(0);
    await expect(page.getByText(/daemon settings/i)).toHaveCount(0);
  }
  // Daemon settings live in Settings only.
  expect(
    readFileSync("components/screens/zkas/ZKasAsset.tsx", "utf8"),
  ).not.toContain("zkas/settings");
  expect(existsSync("components/screens/zkas/ZKasHistoryEntry.tsx")).toBe(
    false,
  );
  expect(errors).toEqual([]);
});

test("the longest status and the notice fit 375 px, with no Refresh", async ({
  page,
}) => {
  await open(page, "zkas=1", {
    state: { balanceSompi: SOMPI, synced: false, missingHistory: true },
    record: {
      status: "submitting",
      txid: "ab".repeat(32),
      selection: { walletId: "w1", accountIndex: 0, network: "mainnet" },
    },
  });
  await expect(status(page)).toHaveText(
    "Wallet history is incomplete. Balance is not final.",
  );
  await expect(refresh(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Review" })).toBeVisible();
  const fit = await page.evaluate(() => {
    const popup = document.getElementById("popup")!.getBoundingClientRect();
    const scroller = document.querySelector(".overflow-y-scroll")!;
    const out = [
      ...document.querySelectorAll(
        '[data-testid="zkas-status"], [data-testid="zkas-status"] ~ *',
      ),
    ]
      .map((el) => el.getBoundingClientRect())
      .filter((b) => b.left < popup.left || b.right > popup.right);
    return {
      width: popup.width,
      overflow: scroller.scrollWidth - scroller.clientWidth,
      out: out.length,
    };
  });
  expect(fit).toEqual({ width: 375, overflow: 0, out: 0 });
});

test("with no ZKas account the dashboard explains and disables both actions", async ({
  page,
}) => {
  // A Ledger: no ZKas account; the classic list and the Ledger gating stay.
  const { errors } = await open(page, "zkas=1&wallet=ledger", {
    account: null,
    accountError: "The selected wallet has no ZKas account",
  });
  await expect(status(page)).toHaveText(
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
  await expect(page.getByTestId("kas-row")).toBeVisible();
  for (const label of ["Deploy", "Mint"]) {
    await expect(kaspaAction(page, label)).toHaveClass(/opacity-40/);
    await expect(kaspaAction(page, label)).toHaveAttribute(
      "data-tooltip-content",
      `Ledger doesn’t support ${label.toLowerCase()} function currently.`,
    );
  }
  for (const label of ["Swap", "Bridge"])
    await expect(navButton(page, label)).toHaveAttribute(
      "aria-label",
      `${label}. Ledger doesn't support ${label} function currently.`,
    );
  expect(await calls(page)).toEqual(["account"]);
  expect(errors).toEqual([]);
});

test("a spending-seed wallet: ZKAS only, Kaspa actions gated, no Kaspa hook or request gets its address", async ({
  page,
}) => {
  const { errors, requests } = await open(page, "zkas=1&wallet=zkasSeed");
  await expect(status(page)).toHaveText("Shielded balance synced");
  // Same chrome.
  await expect(chip(page)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Search assets" }),
  ).toBeVisible();
  await expect(banner(page, "ZKas Mainnet · Experimental")).toBeVisible();
  expect(await tabLabels(page)).toEqual(["Assets", "NFT", "Names", "Text"]);
  // Assets is the ZKAS row only, and nothing to manage.
  await expect(row(page)).toBeVisible();
  await expect(page.getByTestId("kas-row")).toHaveCount(0);
  await expect(gear(page)).toHaveCount(0);
  for (const name of ["NFT", "Names", "Text"]) {
    await tab(page, name).click();
    await expect(page.getByText(ZKAS_ONLY, { exact: true })).toBeVisible();
    await expect(gear(page)).toHaveCount(0);
  }
  await tab(page, "Assets").click();
  // Deploy, Mint, Swap and Bridge are off, with the seed copy.
  for (const label of ["Deploy", "Mint"]) {
    await expect(kaspaAction(page, label)).toHaveClass(/opacity-40/);
    await expect(kaspaAction(page, label)).toHaveAttribute(
      "data-tooltip-content",
      `${ZKAS_ONLY} ${label} needs a Kaspa wallet.`,
    );
    await kaspaAction(page, label).click();
  }
  expect(await win<string[]>(page, "__opened")).toEqual([]);
  for (const label of ["Swap", "Bridge"]) {
    await expect(navButton(page, label)).toHaveAttribute(
      "aria-label",
      `${label}. ${ZKAS_ONLY} ${label} needs a Kaspa wallet.`,
    );
    await expect(navButton(page, label)).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    // aria-disabled: Playwright will not click it, a user still can.
    await navButton(page, label).dispatchEvent("click");
    await expect(row(page)).toBeVisible();
  }
  // The addresses menu has the ZKas row only.
  await chip(page).click();
  await expect(page.getByText("ZKas Mainnet", { exact: true })).toBeVisible();
  for (const name of ["Kaspa", "Kasplex", "Igra"])
    await expect(page.getByText(new RegExp(`^${name}`))).toHaveCount(0);
  await chip(page).click();
  // Search: no Kaspa candidate, ZKAS still.
  await page.getByRole("button", { name: "Search assets" }).click();
  await page.getByRole("textbox").fill("kas");
  await expect(zkasResult(page)).toBeVisible();
  await expect(page.getByRole("button", { name: /^KAS\b/ })).toHaveCount(0);

  expect(await kaspaAddresses(page)).toEqual([]);
  expect(await mounted(page)).toEqual([]);
  const bare = SEED_ADDRESS.slice("zkas:".length);
  expect(requests.filter((u) => u.includes(bare))).toEqual([]);
  expect(errors).toEqual([]);
});

test("switching networks live: Kaspa makes no ZKas call, ZKas loads once, back on Kaspa none; the tab stays", async ({
  page,
}) => {
  const { errors } = await open(page, "connected=1");
  await expect(page.getByTestId("kas-row")).toBeVisible();
  await tab(page, "NFT").click();
  expect(await calls(page)).toEqual([]);

  await writeSettings(page, ZKAS);
  await expect(status(page)).toHaveText("Shielded balance synced");
  await expect(banner(page, "ZKas Mainnet · Experimental")).toBeVisible();
  expect(await calls(page)).toEqual(["account", "record", "state"]);
  await expect(tab(page, "NFT")).toHaveClass(/border-cyan-500/);

  await writeSettings(page, KASPA);
  await expect(banner(page, "ZKas Mainnet · Experimental")).toHaveCount(0);
  await expect(status(page)).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(await calls(page)).toEqual(["account", "record", "state"]);
  await expect(tab(page, "NFT")).toHaveClass(/border-cyan-500/);
  expect(errors).toEqual([]);
});

test("a switch to Kaspa while the state loads drops the stale result", async ({
  page,
}) => {
  const { errors } = await open(page, "zkas=1&connected=1", {
    holdState: true,
  });
  await expect.poll(() => calls(page)).toEqual(["account", "record", "state"]);
  await writeSettings(page, KASPA);
  await expect(banner(page, "ZKas Mainnet · Experimental")).toHaveCount(0);
  await page.evaluate(() =>
    (window as unknown as { __releaseState: () => void }).__releaseState(),
  );
  await page.waitForTimeout(500);
  await expect(status(page)).toHaveCount(0);
  await expect(headline(page)).not.toContainText("ZKAS");
  await expect(row(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("on Kaspa a spending-seed wallet is asked to choose a Kaspa wallet", async ({
  page,
}) => {
  const { errors } = await open(page, "wallet=zkasSeed");
  await expect(
    page.getByRole("heading", { name: "Choose a Kaspa wallet" }),
  ).toBeVisible();
  expect(await calls(page)).toEqual([]);
  expect(await kaspaAddresses(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test("leaving Choose a Kaspa wallet: while the context still holds the seed account, no Kaspa hook mounts", async ({
  page,
}) => {
  const { errors } = await open(page, "wallet=zkasSeed&connected=1");
  await expect(
    page.getByRole("heading", { name: "Choose a Kaspa wallet" }),
  ).toBeVisible();
  // The switcher picks a recovery-phrase wallet: walletSettings names it, the
  // context wallet and account are still the seed ones (one commit in the app;
  // held here until __setWallet).
  await page.evaluate(() =>
    (
      window as unknown as { __selectWallet: (t: string) => void }
    ).__selectWallet("mnemonic"),
  );
  await expect(
    page.getByRole("heading", { name: "Choose a Kaspa wallet" }),
  ).toHaveCount(0);
  const skeleton = page.locator("div.h-\\[54px\\].animate-pulse");
  await expect(skeleton).toHaveCount(1);
  await page.waitForTimeout(300);
  await expect(skeleton).toHaveCount(1);
  await expect(headline(page)).toHaveCount(0);
  await expect(page.getByTestId("kas-row")).toHaveCount(0);
  expect(await mounted(page)).toEqual([]);
  expect(await kaspaAddresses(page)).toEqual([]);
  // A Kaspa dashboard: no seed copy, Deploy and Mint not seed-gated.
  await expect(page.getByText(ZKAS_ONLY, { exact: true })).toHaveCount(0);
  for (const label of ["Deploy", "Mint"]) {
    await expect(kaspaAction(page, label)).not.toHaveClass(/opacity-40/);
    await expect(kaspaAction(page, label)).not.toHaveAttribute(
      "data-tooltip-content",
      new RegExp(ZKAS_ONLY),
    );
  }

  // The context catches up: the classic dashboard, Kaspa addresses only.
  await page.evaluate(() =>
    (window as unknown as { __setWallet: (t: string) => void }).__setWallet(
      "mnemonic",
    ),
  );
  await expect(page.getByTestId("kas-row")).toBeVisible();
  await expect(headline(page)).toHaveText("$0.00");
  await expect(skeleton).toHaveCount(0);
  expect(await mounted(page)).toEqual([
    "useTotalBalance",
    "usePortfolioPerformance",
  ]);
  const seen = await kaspaAddresses(page);
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.filter((a) => !a.endsWith(" kaspa:qowner"))).toEqual([]);
  expect(await calls(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test("a ZKAS recent search shows and opens from the ZKas dashboard, never from Kaspa", async ({
  page,
}) => {
  const { errors } = await open(page, "zkas=1&connected=1");
  const searchButton = page.getByRole("button", { name: "Search assets" });
  const recentHeading = page.getByRole("heading", { name: "Recent" });
  const zkasRecent = page.locator('[data-recent-remove="zkas"]');
  const kasRecent = page.locator('[data-recent-remove="kas"]');
  const recentActivity = detail(page);

  // Pick ZKAS once: it is stored as a recent search.
  await searchButton.click();
  await page.getByRole("textbox").fill("zkas");
  await zkasResult(page).click();
  await expect(recentActivity).toBeVisible();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(row(page)).toBeVisible();

  // On ZKas it is listed and opens the detail.
  await searchButton.click();
  await expect(recentHeading).toBeVisible();
  await expect(zkasRecent).toHaveCount(1);
  await zkasResult(page).click();
  await expect(recentActivity).toBeVisible();

  // On Kaspa (same account, same recents key) it is not listed, though the
  // list loads: a KAS pick shows next to where it would be.
  await page.goto(`${base}/?connected=1`);
  await searchButton.click();
  await page.getByRole("textbox").fill("kas");
  await page
    .getByRole("button", { name: /^KAS\b/ })
    .first()
    .click();
  await expect(landed(page)).toHaveText("/kas-asset");
  await page.getByRole("button", { name: "Go back" }).click();
  await searchButton.click();
  await expect(recentHeading).toBeVisible();
  await expect(kasRecent).toHaveCount(1);
  await expect(zkasRecent).toHaveCount(0);
  await expect(zkasResult(page)).toHaveCount(0);
  // Both are still stored: the filter is in the view, not the store.
  expect(
    await page.evaluate(() =>
      Object.entries(localStorage)
        .filter(([k]) => k.includes("recentAssetSearches:mainnet:kaspa:"))
        .flatMap(([, v]) =>
          (JSON.parse(v) as { id: string }[]).map((i) => i.id),
        ),
    ),
  ).toEqual(["kas", "zkas"]);
  expect(errors).toEqual([]);
});

for (const v of [
  { path: "/swap", screen: "Swap screen" },
  { path: "/bridge", screen: "Bridge screen" },
]) {
  test(`the router sends a spending seed back from ${v.path}`, async ({
    page,
  }) => {
    // The router's own SwapRoute/BridgeRoute (tests/zkas-dashboard/router-guards.tsx).
    const { errors } = await open(page, `route=${v.path}&zkas=1`);
    await expect(page.getByTestId("guarded")).toHaveText(v.screen);

    await page.goto(`${base}/?route=${v.path}&zkas=1&wallet=zkasSeed`);
    await expect(status(page)).toHaveText("Shielded balance synced");
    await expect(row(page)).toBeVisible();
    await expect(page.getByTestId("guarded")).toHaveCount(0);

    await page.goto(`${base}/?route=${v.path}&wallet=zkasSeed`);
    await expect(
      page.getByRole("heading", { name: "Choose a Kaspa wallet" }),
    ).toBeVisible();
    await expect(page.getByTestId("guarded")).toHaveCount(0);

    await page.goto(`${base}/?route=${v.path}&connected=1&wallet=ledger`);
    await expect(page.getByTestId("kas-row")).toBeVisible();
    await expect(page.getByTestId("guarded")).toHaveCount(0);
    expect(await kaspaAddresses(page)).not.toContainEqual(
      expect.stringContaining("zkas:"),
    );
    expect(errors).toEqual([]);
  });
}

for (const v of [
  { key: "mainnet", query: "connected=1" },
  { key: "testnet", query: "connected=1&testnet=1" },
  { key: "Ledger", query: "connected=1&wallet=ledger" },
]) {
  test(`Kaspa ${v.key}: the classic dashboard, no ZKas element or call`, async ({
    page,
  }) => {
    const { errors } = await open(page, v.query);
    await expect(page.getByTestId("kas-row")).toBeVisible();
    await expect(chip(page)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Search assets" }),
    ).toBeVisible();
    expect(await actionLabels(page)).toEqual([
      "Send",
      "Receive",
      "Deploy",
      "Mint",
    ]);
    expect(await tabLabels(page)).toEqual(["Assets", "NFT", "Names", "Text"]);
    await expect(gear(page)).toBeVisible();
    await expect(banner(page, "You’re in testnet mode")).toHaveCount(
      v.key === "testnet" ? 1 : 0,
    );
    await expect(banner(page, "ZKas Mainnet · Experimental")).toHaveCount(0);
    await expect(status(page)).toHaveCount(0);
    await expect(row(page)).toHaveCount(0);
    await expect(headline(page)).toHaveText("$0.00");
    await expect(page.locator('[data-tooltip-id="performance"]')).toHaveCount(
      1,
    );
    expect(await mounted(page)).toEqual([
      "useTotalBalance",
      "usePortfolioPerformance",
    ]);

    await action(page, "Send").click();
    await expect(landed(page)).toHaveText("/asset-select");
    await page.getByRole("button", { name: "Go back" }).click();
    await action(page, "Receive").click();
    await expect(landed(page)).toHaveText("/receive/select-address");
    expect(await calls(page)).toEqual([]);
    expect(
      (await kaspaAddresses(page)).filter((a) => a.includes("zkas:")),
    ).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("the router mounts WalletDashboard at /dashboard and ZKasAsset at /zkas-asset; ZKas send goes back", () => {
  const router = readFileSync("entrypoints/popup/router.tsx", "utf8");
  expect(router).toContain(
    '{ path: "dashboard", element: <WalletDashboard /> }',
  );
  const zkasAsset = router.slice(
    router.indexOf('path: "zkas-asset"'),
    router.indexOf("</ZKasOnly>", router.indexOf('path: "zkas-asset"')),
  );
  expect(zkasAsset).toContain("<ZKasAsset />");
  expect(zkasAsset).not.toContain("Navigate");
  // ZKas send's path is unchanged: ordinary popups depend on it.
  expect(router).toContain('path: "zkas/send"');
  // Swap and Bridge: rendered in "the router sends a spending seed back …".

  // The shared send screens: details goes back where it came from, confirm
  // back to details (tests/zkas-send.spec.ts renders both).
  expect(router).toContain(
    'import ZKasSend from "@/components/send/zkas-send/ZKasSend";',
  );
  expect(existsSync("components/screens/zkas/ZKasSend.tsx")).toBe(false);
  const send = readFileSync("components/send/zkas-send/ZKasSend.tsx", "utf8");
  expect(send).toContain("const goBack = () => navigate(-1);");
  expect(send).toContain("<TokenSendDetails asset={asset} onBack={goBack} />");
  expect(send).toContain(
    'onBack={isConfirming ? undefined : () => setStep("details")}',
  );
});
