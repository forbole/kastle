import { expect, test, type Page } from "@playwright/test";
import { build } from "vite";
import http from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// The ZKAS send renders the shared token send screens (details, confirm,
// sending, success / fail) built by tests/zkas-send/vite.config.mjs, with the
// ZKas popup client stubbed. The fixture balance is 10 ZKAS.

const OWNER = "zkas:qowneraddress0000";
const RECIPIENT = "zkas:qrecipient0000";
const HASH = "#/zkas/send";

let base: string;
let server: http.Server;

test.beforeAll(async () => {
  const outDir = path.join(tmpdir(), `kastle-zkas-send-${process.pid}`);
  // vite.build sets NODE_ENV=production in the worker; restore it for the
  // React specs that run after in the same worker.
  const nodeEnv = process.env.NODE_ENV;
  try {
    await build({
      configFile: path.resolve("tests/zkas-send/vite.config.mjs"),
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
        { ".js": "text/javascript", ".css": "text/css" }[path.extname(file)] ??
        "text/html",
    });
    res.end(readFileSync(file));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
test.afterAll(() => server?.close());

// Opens the asset page, then Send: Back has somewhere to go.
async function open(page: Page, query = "") {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${base}/?${query}#/zkas-asset`);
  await page.getByRole("link", { name: "Open ZKAS send" }).click();
  return errors;
}
async function openDetails(page: Page, query = "") {
  const errors = await open(page, query);
  await expect(page.getByText("Send to ...")).toBeVisible();
  return errors;
}

const address = (page: Page) => page.locator("textarea");
const amount = (page: Page) => page.locator('input[inputmode="decimal"]');
const next = (page: Page) => page.getByRole("button", { name: "Next" });
const confirm = (page: Page) => page.getByRole("button", { name: "Confirm" });
const hash = (page: Page) => page.evaluate(() => location.hash);
const sends = (page: Page) => page.evaluate(() => window.__zkasSend.sends);
const explorer = (page: Page) => page.getByText("View in explorer");
const openSend = (page: Page) =>
  page.getByRole("button", { name: "Open Send" });
const viewHistory = (page: Page) =>
  page.getByRole("button", { name: "View history" });
const amountError = (page: Page) => page.locator("span.text-red-500");

// The element lies inside the 375 px popup and does not overflow its own box.
async function fitsPopup(page: Page, locator: ReturnType<Page["locator"]>) {
  const box = await locator.evaluate((el) => {
    const popup = document.getElementById("popup")!.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return {
      inside: r.left >= popup.left && r.right <= popup.right,
      overflow: el.scrollWidth - el.clientWidth,
      width: popup.width,
    };
  });
  expect(box).toEqual({ inside: true, overflow: 0, width: 375 });
}

async function fill(page: Page, to: string, value: string) {
  await address(page).fill(to);
  await amount(page).fill(value);
  await expect(next(page)).toBeEnabled();
}

test("details use the shared token send layout: Send header, recipient, balance and Max, asset and fiat fields, Fee, Next", async ({
  page,
}) => {
  const errors = await openDetails(page);
  await expect(page.getByRole("heading", { name: "Send" })).toBeVisible();
  await expect(address(page)).toHaveAttribute(
    "placeholder",
    "Enter ZKas address",
  );
  // Balance row and Max.
  const balanceRow = page.locator("span.font-semibold", { hasText: "Balance" });
  await expect(balanceRow).toBeVisible();
  await expect(page.getByText("10 ZKAS", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Max" })).toBeVisible();
  // Asset field: the ZKAS mark with the ZKas badge, not the Kaspa one.
  const assetButton = page.locator("button:has(img)", { hasText: /^ZKAS$/ });
  await expect(assetButton).toBeVisible();
  // Inlined SVGs (base64): the ZKas mark carries aria-label="ZKas". The token
  // image starts on the Kaspa default until its effect applies the logo.
  const marks = () =>
    assetButton
      .locator("img")
      .evaluateAll((els) => els.map((el) => (el as HTMLImageElement).src))
      .then((srcs) =>
        srcs.map((src) =>
          Buffer.from(src.split(",")[1] ?? "", "base64")
            .toString()
            .includes('aria-label="ZKas"'),
        ),
      );
  await expect.poll(marks).toEqual([true, true]);
  // Fiat field: ZKAS is pegged 1:1 to KAS (stub price $0.1), so 2 ZKAS is $0.2.
  await expect(page.getByText("USD", { exact: true })).toBeVisible();
  await amount(page).fill("2");
  await expect(page.locator('input[name="amountFiat"]')).toHaveValue("0.2");
  // Fee: the approved ceiling.
  await expect(page.getByText("Fee", { exact: true })).toBeVisible();
  await expect(page.getByText("Max 0.03 ZKAS", { exact: true })).toBeVisible();
  await expect(page.locator('[data-tooltip-id="fee-tooltip"]')).toHaveAttribute(
    "data-tooltip-content",
    /fee ceiling, not a fixed charge/,
  );
  await expect(next(page)).toBeDisabled();
  // The popup send has no memo and no editable fee.
  await expect(page.getByText(/memo/i)).toHaveCount(0);
  await expect(page.locator("input")).toHaveCount(2);
  // The asset field does not leave for the Kaspa asset picker; no recents.
  await assetButton.click();
  await address(page).focus();
  expect(await hash(page)).toBe(HASH);
  await expect(page.getByText("Send to ...")).toBeVisible();
  await expect(page.getByText(/recent/i)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the recipient must be a mainnet ZKas address", async ({ page }) => {
  await openDetails(page);
  await amount(page).fill("1");
  for (const bad of ["kaspa:qrecipient1", "zkastest:qabc", "zkas:", "hello"]) {
    await address(page).fill(bad);
    await expect(page.getByText("Enter a mainnet ZKas address")).toBeVisible();
    await expect(next(page)).toBeDisabled();
  }
  await address(page).fill(RECIPIENT);
  await expect(page.getByText("Enter a mainnet ZKas address")).toHaveCount(0);
  await expect(next(page)).toBeEnabled();
});

test("sending to the wallet's own ZKas address is blocked", async ({
  page,
}) => {
  await openDetails(page);
  await amount(page).fill("1");
  await address(page).fill(OWNER);
  await expect(
    page.getByText("You cannot send ZKAS to yourself"),
  ).toBeVisible();
  await expect(next(page)).toBeDisabled();
});

test("the amount is at most the balance, with at most 8 decimals; Max leaves room for the fee ceiling", async ({
  page,
}) => {
  await openDetails(page);
  await address(page).fill(RECIPIENT);

  await amount(page).fill("10.5");
  await expect(amountError(page)).toHaveText("Oh, you don’t have enough funds");
  await expect(next(page)).toBeDisabled();

  // The whole balance is allowed; the daemon then needs room for its fee.
  await amount(page).fill("10");
  await expect(amountError(page)).toHaveCount(0);
  await expect(next(page)).toBeEnabled();

  // A ninth decimal is cut as typed.
  await amount(page).fill("1.123456789");
  await expect(amount(page)).toHaveValue("1.12345678");
  await expect(next(page)).toBeEnabled();

  await page.getByRole("button", { name: "Max" }).click();
  await expect(amount(page)).toHaveValue("9.97");
  await expect(next(page)).toBeEnabled();
});

test("amounts the ZKas send would refuse (.5, 5., 01, 007.1) never reach Confirm", async ({
  page,
}) => {
  await openDetails(page);
  await address(page).fill(RECIPIENT);
  for (const bad of [".5", "5.", "01", "007.1"]) {
    await amount(page).fill(bad);
    await expect(amountError(page)).toHaveText(
      "Enter a positive ZKAS amount with at most 8 decimals",
    );
    await expect(next(page)).toBeDisabled();
  }
  // The same amounts written plainly are accepted.
  for (const good of ["0.5", "5", "1", "7.1"]) {
    await amount(page).fill(good);
    await expect(amountError(page)).toHaveCount(0);
    await expect(next(page)).toBeEnabled();
  }
});

test("Max at a balance under the fee ceiling fills 0, which cannot be sent", async ({
  page,
}) => {
  await openDetails(page, "balance=2000000");
  await address(page).fill(RECIPIENT);
  await page.getByRole("button", { name: "Max" }).click();
  await expect(amount(page)).toHaveValue("0");
  await expect(next(page)).toBeDisabled();
});

for (const c of [
  {
    name: "a wallet history the daemon has not finished",
    query: "synced=0",
    text: "The ZKas daemon must finish syncing the full wallet history before sending.",
  },
  {
    name: "missing history",
    query: "missing=1",
    text: "The ZKas daemon must finish syncing the full wallet history before sending.",
  },
  {
    name: "a previous payment that needs review",
    query: "record=submitting",
    text: "A previous ZKas payment needs review. Return to ZKAS and check its history.",
  },
  {
    name: "a testnet account",
    query: "network=testnet",
    text: "The pinned ZKas signer cannot send on testnet.",
  },
]) {
  test(`${c.name}: the Send header and its reason, no form`, async ({
    page,
  }) => {
    const errors = await open(page, c.query);
    await expect(page.getByRole("status")).toHaveText(c.text);
    await expect(page.getByRole("heading", { name: "Send" })).toBeVisible();
    await expect(address(page)).toHaveCount(0);
    await expect(next(page)).toHaveCount(0);
    expect(await hash(page)).toBe(HASH);
    // Back returns where Send was opened from.
    await page.getByRole("button", { name: "Back" }).click();
    await expect(
      page.getByRole("link", { name: "Open ZKAS send" }),
    ).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test("confirm shows the ZKas sender and recipient; Confirm sends with the fee ceiling and no memo; success has no explorer link; the hash never changes", async ({
  page,
}) => {
  const errors = await openDetails(page, "send=hold");
  expect(await hash(page)).toBe(HASH);
  await fill(page, RECIPIENT, "1.5");
  await next(page).click();

  await expect(page.getByRole("heading", { name: "Confirm" })).toBeVisible();
  expect(await hash(page)).toBe(HASH);
  const card = (label: string) =>
    page.locator("div.rounded-lg.border", { hasText: label });
  const from = card("Send from");
  await expect(from).toContainText(OWNER);
  await expect(page.getByText("kaspa:qowner")).toHaveCount(0);
  const to = card("Send to");
  await expect(to).toContainText(RECIPIENT);
  await expect(page.getByText("ZKas", { exact: true })).toHaveCount(2);
  await expect(page.getByText("ZKAS", { exact: true })).toBeVisible();
  await expect(page.getByText("1.5", { exact: true })).toBeVisible();
  await expect(page.getByText("Max 0.03 ZKAS", { exact: true })).toBeVisible();
  // Fiat at the KAS price (stub $0.1): 1.5 ZKAS and the 0.03 ZKAS ceiling.
  await expect(page.getByText("$0.15", { exact: true })).toBeVisible();
  await expect(page.getByText("$0.003", { exact: true })).toBeVisible();

  // Back keeps the details; Next returns to confirm.
  await page.getByRole("button", { name: "Back" }).click();
  await expect(address(page)).toHaveValue(RECIPIENT);
  await expect(amount(page)).toHaveValue("1.5");
  await next(page).click();

  await expect(page.getByRole("button", { name: "Close" })).toBeVisible();
  await confirm(page).click();
  // Signing: a spinner in place of Confirm, no Back and no Close, and a note
  // to keep the window open (the outcome shows only here).
  await expect(page.getByRole("status", { name: "loading" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Back" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Close" })).toHaveCount(0);
  await expect(page.getByText("Sending… Keep this window open.")).toBeVisible();
  expect(await hash(page)).toBe(HASH);
  expect(await sends(page)).toEqual([
    {
      to: RECIPIENT,
      amount: "1.5",
      maxFee: "0.03",
      expectedAccount: {
        walletId: "w1",
        accountIndex: 0,
        network: "mainnet",
        address: OWNER,
      },
    },
  ]);
  await page.evaluate(() => window.__zkasSend.release?.());

  await expect(page.getByText("Sending...")).toBeVisible();
  expect(await hash(page)).toBe(HASH);
  await expect(page.getByText("ZKAS Dispatched")).toBeVisible();
  await expect(
    page.getByText("Your ZKAS has been sent to the recipient's address"),
  ).toBeVisible();
  await expect(explorer(page)).toHaveCount(0);
  // No ZKas explorer: the ID itself, whole and wrapped inside the popup.
  const txidLine = page.getByText(`Transaction ID: ${"cd".repeat(32)}`, {
    exact: true,
  });
  await expect(txidLine).toBeVisible();
  await fitsPopup(page, txidLine);
  expect(await hash(page)).toBe(HASH);
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByText("Dashboard")).toBeVisible();
  expect(errors).toEqual([]);
});

test("a rejected payment shows the shared failure page with its reason and no explorer link", async ({
  page,
}) => {
  const errors = await openDetails(page, "send=fail");
  await fill(page, RECIPIENT, "1");
  await next(page).click();
  await confirm(page).click();
  await expect(page.getByText("Sorry, Your Majesty.")).toBeVisible();
  await expect(
    page.getByText("The daemon rejected the payment: fee above the ceiling."),
  ).toBeVisible();
  await expect(openSend(page)).toHaveCount(0);
  await expect(viewHistory(page)).toHaveCount(0);
  await expect(explorer(page)).toHaveCount(0);
  expect(await hash(page)).toBe(HASH);
  expect(errors).toEqual([]);
});

test("a send refused for its window says nothing was sent and offers Open Send, View history and Close", async ({
  page,
}) => {
  const errors = await openDetails(page, "send=window");
  // The harness page is not an extension page: record the opened tab instead.
  await page.evaluate(() => {
    const opened: string[] = [];
    Object.assign(window, {
      openedTabs: opened,
      browser: {
        runtime: { getURL: (p: string) => `https://popup.example${p}` },
        tabs: { create: ({ url }: { url: string }) => opened.push(url) },
      },
    });
  });
  await fill(page, RECIPIENT, "1");
  await next(page).click();
  await confirm(page).click();
  await expect(page.getByText("Sorry, Your Majesty.")).toBeVisible();
  await expect(
    page.getByText("Payment not sent. Open Send from your ZKAS wallet.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByText(/again|retry|uncertain/i)).toHaveCount(0);
  await expect(explorer(page)).toHaveCount(0);
  const close = page.getByRole("button", { name: "Close" });
  for (const action of [openSend(page), viewHistory(page), close]) {
    await expect(action).toBeInViewport({ ratio: 1 });
    await fitsPopup(page, action);
  }
  // A new page on the send route, with no query for the background to refuse.
  await openSend(page).click();
  expect(
    await page.evaluate(
      () => (window as unknown as { openedTabs: string[] }).openedTabs,
    ),
  ).toEqual(["https://popup.example/popup.html#/zkas/send"]);
  expect(await sends(page)).toHaveLength(1);
  // The ZKAS asset page, which opens on History.
  await viewHistory(page).click();
  await expect.poll(() => hash(page)).toBe("#/zkas-asset");
  expect(errors).toEqual([]);
});

test("an uncertain outcome says so and names the possible transaction", async ({
  page,
}) => {
  await openDetails(page, "send=uncertain");
  await fill(page, RECIPIENT, "1");
  await next(page).click();
  await confirm(page).click();
  await expect(page.getByText("Sorry, Your Majesty.")).toBeVisible();
  await expect(
    page.getByText(
      `The payment outcome is uncertain: the daemon may have broadcast it. Check ZKAS history before sending again. Possible transaction ID: ${"ef".repeat(32)}`,
    ),
  ).toBeVisible();
  await expect(explorer(page)).toHaveCount(0);
  await expect(page.getByText(/Payment not sent/)).toHaveCount(0);
  await expect(openSend(page)).toHaveCount(0);
  expect(await hash(page)).toBe(HASH);
  // The 64-hex ID wraps inside the 375 px popup instead of being clipped.
  const reason = page.getByText(/Possible transaction ID:/);
  await expect(reason).toHaveCSS("overflow-wrap", "anywhere");
  await fitsPopup(page, reason);
});

test("Close is locked only while the payment is sent: after a failure it works again", async ({
  page,
}) => {
  const errors = await openDetails(page, "send=hold-fail");
  await fill(page, RECIPIENT, "1");
  await next(page).click();
  await confirm(page).click();
  await expect(page.getByRole("button", { name: "Close" })).toHaveCount(0);
  await page.evaluate(() => window.__zkasSend.release?.());
  await expect(page.getByText("Sorry, Your Majesty.")).toBeVisible();
  await expect(page.getByText("Sending… Keep this window open.")).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByText("Dashboard")).toBeVisible();
  expect(errors).toEqual([]);
});

test("an uncertain outcome without a transaction id still warns", async ({
  page,
}) => {
  await openDetails(page, "send=uncertain-notx");
  await fill(page, RECIPIENT, "1");
  await next(page).click();
  await confirm(page).click();
  await expect(
    page.getByText(
      "The payment outcome is uncertain: the daemon may have broadcast it. Check ZKAS history before sending again.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(explorer(page)).toHaveCount(0);
  await expect(page.getByText(/Payment not sent/)).toHaveCount(0);
  await expect(openSend(page)).toHaveCount(0);
});
