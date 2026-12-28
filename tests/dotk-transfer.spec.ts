import { expect, test, type Page } from "@playwright/test";
import { build } from "vite";
import http from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DOTK_WRITES_FROZEN_MESSAGE } from "@/lib/dotk/writes-gate";

// The real dotK transfer flow, built by tests/dotk-transfer/vite.config.mjs with
// a fake Registrar. A fake PostHog drives the real useFeatureFlags and the real
// writes gate, so a flip reaches the screen and the gate as it does in the popup.

const RECIPIENT = "kaspa:qrecipient1";
const TXID = "f".repeat(64);
const PAUSED =
  "Transferring .k names is paused while dotK migrates to v2. Your names stay in your wallet.";
const UNAVAILABLE = "Transferring .k names is unavailable right now.";

let base: string;
let server: http.Server;

test.beforeAll(async () => {
  const outDir = path.join(tmpdir(), `kastle-dotk-transfer-${process.pid}`);
  // vite.build sets NODE_ENV=production in the worker; restore it for the
  // React specs that run after in the same worker.
  const nodeEnv = process.env.NODE_ENV;
  try {
    await build({
      configFile: path.resolve("tests/dotk-transfer/vite.config.mjs"),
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
    // Nothing outside the build dir, whatever `..` the URL carries.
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

const confirm = (page: Page) => page.getByRole("button", { name: "Confirm" });
const h = (page: Page) =>
  page.evaluate(() => {
    const { plans, submits, openedTabs } = window.__dotkTransfer;
    return { plans, submits, openedTabs };
  });
const setFlags = (page: Page, flags: Record<string, boolean>) =>
  page.evaluate((f) => window.__dotkTransfer.setFlags(f), flags);

/** Opens the flow with writes on and walks it to the confirm step. */
async function planTransfer(page: Page, query = "") {
  await page.goto(`${base}/?writes=1${query}`);
  await page.getByPlaceholder("Enter wallet address or name").fill(RECIPIENT);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(confirm(page)).toBeVisible();
  expect(await h(page)).toMatchObject({
    plans: [{ name: "alice.k", recipient: RECIPIENT }],
    submits: [],
  });
}

test("writes closed: the route shows the paused copy and plans nothing", async ({
  page,
}) => {
  await page.goto(`${base}/`);
  await expect(page.getByText(PAUSED)).toBeVisible();
  await expect(page.locator("textarea")).toHaveCount(0);
  expect(await h(page)).toMatchObject({ plans: [], submits: [] });

  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByText("name page")).toBeVisible();
});

test("writes close on the confirm step: the paused copy replaces it", async ({
  page,
}) => {
  await planTransfer(page);
  await setFlags(page, { dotk_writes_enabled_extension: false });
  await expect(page.getByText(PAUSED)).toBeVisible();
  await expect(confirm(page)).toHaveCount(0);
  expect((await h(page)).submits).toEqual([]);
});

test("writes close as Confirm is pressed: the broadcast fails unsent", async ({
  page,
}) => {
  await planTransfer(page);
  // One task: the gate closes, and Confirm is pressed before React can swap the
  // confirm step for the refusal.
  await page.evaluate(() => {
    const button = [...document.querySelectorAll("button")].find(
      (b) => b.textContent === "Confirm",
    )!;
    window.__dotkTransfer.setFlags({ dotk_writes_enabled_extension: false });
    button.click();
  });
  await expect(page.getByText("Sorry, Your Majesty.")).toBeVisible();
  await expect(page.getByText(DOTK_WRITES_FROZEN_MESSAGE)).toBeVisible();
  expect((await h(page)).submits).toEqual([]);
});

for (const flag of [
  "dotk_writes_enabled_extension",
  "dotk_reads_enabled_extension",
]) {
  test(`${flag} off while submit is pending: broadcast and success still show`, async ({
    page,
  }) => {
    await planTransfer(page, "&submit=hold");
    await confirm(page).click();
    await expect(page.getByText("Transferring...")).toBeVisible();
    await expect.poll(async () => (await h(page)).submits).toEqual([RECIPIENT]);

    await setFlags(page, { [flag]: false });
    // Let React commit the flip before asserting that nothing changed.
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    );
    await expect(page.getByText("Transferring...")).toBeVisible();
    await expect(page.getByText(PAUSED)).toHaveCount(0);
    await expect(page.getByText(UNAVAILABLE)).toHaveCount(0);

    await page.evaluate(() => window.__dotkTransfer.release!());
    await expect(
      page.getByText("Your domain has been successfully transferred."),
    ).toBeVisible();
    // The screen carries the txid in its explorer link only.
    await page.getByRole("button", { name: "View in explorer" }).click();
    expect(await h(page)).toMatchObject({
      submits: [RECIPIENT],
      openedTabs: [`https://explorer.kaspa.org/txs/${TXID}`],
    });
  });
}
