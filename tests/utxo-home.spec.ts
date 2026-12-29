import { expect, test, type Page } from "@playwright/test";
import { build } from "vite";
import http from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { UtxoOverview } from "@/lib/utxo/overview";

// Where Home, the settings and the intro lead to the UTXO screens: the real
// ones, in the tests/asset-detail harness, with a given UTXO overview.

let base: string;
let server: http.Server;

test.beforeAll(async () => {
  const outDir = path.join(tmpdir(), `kastle-utxo-home-${process.pid}`);
  // vite.build sets NODE_ENV=production in this worker; keep it for React.
  const env = process.env.NODE_ENV;
  await build({
    configFile: path.resolve("tests/asset-detail/vite.config.mjs"),
    build: { outDir },
    logLevel: "warn",
  });
  if (env === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = env;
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
          ".svg": "image/svg+xml",
        }[path.extname(file)] ?? "text/html",
    });
    res.end(readFileSync(file));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
test.afterAll(() => server?.close());

const FRAGMENTED: Partial<UtxoOverview> = {
  utxoCount: 52,
  totalSompi: "32115420000000",
  smallCount: 48,
  isSmallCombinable: true,
  showBanner: true,
};

/** Opens `route`; the returned list fills with uncaught page errors. */
async function open(
  page: Page,
  {
    route = "/dashboard-home",
    utxo,
    isModeOn = false,
    isHidden = false,
    isSettingsLoading = false,
  }: {
    route?: string;
    utxo?: Partial<UtxoOverview>;
    isModeOn?: boolean;
    isHidden?: boolean;
    isSettingsLoading?: boolean;
  },
) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const query = new URLSearchParams({
    route,
    ...(utxo && { utxo: JSON.stringify(utxo) }),
    ...(isModeOn && { utxoMode: "1" }),
    ...(isHidden && { hidden: "1" }),
    ...(isSettingsLoading && { settingsLoading: "1" }),
  });
  await page.goto(`${base}/?${query}`);
  return errors;
}

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const tab = (page: Page, name: string) =>
  page.locator("span.cursor-pointer").filter({ hasText: name });
const banner = (page: Page) => page.getByText("Lower your send fees");
const sheet = (page: Page) =>
  page.getByRole("dialog", { name: "What is a UTXO?" });
const modeSwitch = (page: Page) =>
  page.getByRole("switch", { name: "UTXO mode" });
const landed = (page: Page) => page.getByTestId("landed");
const openedFullTabs = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __openedUtxo?: unknown[] }).__openedUtxo,
  );

test("nothing to offer: no banner, and the four tabs of before", async ({
  page,
}) => {
  const errors = await open(page, {
    utxo: { ...FRAGMENTED, showBanner: false },
  });
  for (const name of ["Assets", "NFT", "Names", "Text"]) {
    await expect(tab(page, name)).toBeVisible();
  }
  await expect(tab(page, "UTXO")).toHaveCount(0);
  await expect(banner(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the banner sits between the tabs and the assets, and leads to the combine", async ({
  page,
}) => {
  const errors = await open(page, { utxo: FRAGMENTED });
  await expect(page.getByText("Combine 48 small UTXOs")).toBeVisible();
  const y = async (of: ReturnType<typeof banner>) =>
    (await of.boundingBox())!.y;
  expect(await y(tab(page, "Assets"))).toBeLessThan(await y(banner(page)));
  expect(await y(banner(page))).toBeLessThan(
    await y(page.getByTestId("kas-row")),
  );
  // about this wallet's KAS: not over the NFTs
  await tab(page, "NFT").click();
  await expect(banner(page)).toHaveCount(0);
  await tab(page, "Assets").click();

  await button(page, "Combine").click();
  await expect(landed(page)).toHaveText("/utxo-combine");
  expect(errors).toEqual([]);
});

test("the sheet covers the bottom navigation; Escape and the X close it", async ({
  page,
}) => {
  await open(page, { utxo: FRAGMENTED });
  // the bottom navigation's own button
  const nav = (await button(page, "Home").boundingBox())!;
  const isCovered = () =>
    page.evaluate(
      ([x, y]) =>
        !!document
          .elementFromPoint(x, y)
          ?.closest('[role="dialog"], [aria-label="Close"]'),
      [nav.x + nav.width / 2, nav.y + nav.height / 2] as const,
    );
  expect(await isCovered()).toBe(false);
  await button(page, "What is a UTXO?").click();
  await expect(sheet(page)).toBeVisible();
  expect(await isCovered()).toBe(true);
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);

  await button(page, "What is a UTXO?").click();
  await sheet(page).getByRole("button", { name: "Close" }).click();
  await expect(sheet(page)).toHaveCount(0);
});

test("the sheet's Combine now: the popup's review, or the full tab with fewer than two small", async ({
  page,
}) => {
  await open(page, { utxo: FRAGMENTED });
  await button(page, "What is a UTXO?").click();
  await button(page, "Combine now").click();
  await expect(landed(page)).toHaveText("/utxo-combine");

  await open(page, {
    route: "/utxo-mode-intro",
    utxo: {
      ...FRAGMENTED,
      smallCount: 1,
      isSmallCombinable: false,
      showBanner: false,
    },
  });
  await button(page, "What is a UTXO?").click();
  await button(page, "Combine now").click();
  expect(await openedFullTabs(page)).toEqual([{ select: "small" }]);
});

test("the sheet's Combine now with small UTXOs worth less than their fee: the full tab, not the popup's review", async ({
  page,
}) => {
  await open(page, {
    route: "/utxo-mode-intro",
    utxo: { ...FRAGMENTED, isSmallCombinable: false, showBanner: false },
  });
  await button(page, "What is a UTXO?").click();
  await button(page, "Combine now").click();
  await expect.poll(() => openedFullTabs(page)).toEqual([{ select: "small" }]);
  await expect(landed(page)).toHaveCount(0);
});

test("UTXO mode turned on in the sheet: the intro shows the first time only", async ({
  page,
}) => {
  await open(page, { utxo: FRAGMENTED });
  await button(page, "What is a UTXO?").click();
  await expect(modeSwitch(page)).not.toBeChecked();
  await modeSwitch(page).click();
  await expect(page.getByText("UTXO mode is on")).toBeVisible();
  await button(page, "View UTXOs").click();
  expect(await openedFullTabs(page)).toEqual([{}]);
  await button(page, "Close").click();
  await expect(tab(page, "UTXO")).toHaveCount(1);

  await button(page, "What is a UTXO?").click();
  await expect(modeSwitch(page)).toBeChecked();
  await modeSwitch(page).click();
  await expect(modeSwitch(page)).not.toBeChecked();
  await modeSwitch(page).click();
  await expect(modeSwitch(page)).toBeChecked();
  await expect(sheet(page)).toBeVisible();
  await expect(page.getByText("UTXO mode is on")).toHaveCount(0);
});

test("the tab row fades out where a tab is cut off, and only there", async ({
  page,
}) => {
  const errors = await open(page, { utxo: FRAGMENTED, isModeOn: true });
  const utxoTab = tab(page, "UTXO");
  const row = utxoTab.locator("..");
  const gear = (await button(page, "Manage Assets").boundingBox())!;
  const right = async () => {
    const box = (await utxoTab.boundingBox())!;
    return box.x + box.width;
  };
  // not scrolled: the last tab is cut off, the first one is not
  await expect(row).toHaveCSS("mask-image", /^linear-gradient\(to left/);
  expect(await right()).toBeGreaterThan(gear.x);

  // in between: both are, and only this fade has a calc()
  await row.evaluate((el) => el.scrollTo({ left: 15 }));
  await expect(row).toHaveCSS("mask-image", /calc\(/);

  // scrolled to the end: the other way round
  await row.evaluate((el) => el.scrollTo({ left: el.scrollWidth }));
  await expect(row).toHaveCSS(
    "mask-image",
    /^linear-gradient\(to right(?!.*calc\()/,
  );
  expect(await right()).toBeLessThanOrEqual(gear.x + 1);

  // the faded part of a tab still takes the click
  await row.evaluate((el) => el.scrollTo({ left: 0 }));
  await expect(row).toHaveCSS("mask-image", /^linear-gradient\(to left/);
  await page.mouse.click(gear.x - 6, gear.y + gear.height / 2);
  await expect(utxoTab).toHaveClass(/text-cyan-500/);
  await expect(row).not.toHaveCSS("mask-image", /to left|calc\(/);
  expect(errors).toEqual([]);
});

test("four tabs fit: no fade", async ({ page }) => {
  await open(page, { utxo: FRAGMENTED });
  const row = tab(page, "Text").locator("..");
  await expect(row).toBeVisible();
  // the fade would be there by now
  await page.waitForTimeout(300);
  await expect(row).toHaveCSS("mask-image", "none");
});

test("the fifth tab scrolls into view and shows the count, the total and the way in", async ({
  page,
}) => {
  const errors = await open(page, { utxo: FRAGMENTED, isModeOn: true });
  const utxoTab = tab(page, "UTXO");
  await utxoTab.click();
  const box = (await utxoTab.boundingBox())!;
  const popup = (await page.locator("#popup").boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(popup.x);
  expect(box.x + box.width).toBeLessThanOrEqual(popup.x + popup.width);
  await expect(page.getByText("52 UTXOs · 321,154.20 KAS")).toBeVisible();
  // the offer stands above the card
  await expect(banner(page)).toBeVisible();
  await expect(page.getByTestId("kas-row")).toHaveCount(0);
  await button(page, "Open").click();
  expect(await openedFullTabs(page)).toEqual([{}]);
  // the row does not push the page sideways
  expect(
    await page.locator("#popup").evaluate((el) => el.scrollWidth),
  ).toBeLessThanOrEqual(375);
  expect(errors).toEqual([]);
});

test("the UTXO card without UTXOs, with one, with hidden balances, and before they are known", async ({
  page,
}) => {
  const show = async (options: Parameters<typeof open>[1]) => {
    await open(page, { isModeOn: true, ...options });
    await tab(page, "UTXO").click();
  };
  await show({ utxo: { utxoCount: 0, totalSompi: "0" } });
  await expect(page.getByText("No UTXOs yet")).toBeVisible();
  await expect(button(page, "Open")).toHaveCount(0);

  await show({ utxo: { utxoCount: 1, totalSompi: "250000000" } });
  await expect(page.getByText("1 UTXO · 2.50 KAS")).toBeVisible();
  await expect(page.getByText("Nothing to combine")).toBeVisible();

  await show({ utxo: FRAGMENTED, isHidden: true });
  await expect(page.getByText("52 UTXOs · ***** KAS")).toBeVisible();

  await show({});
  await expect(tab(page, "UTXO")).toHaveClass(/text-cyan-500/);
  await expect(page.getByText(/UTXOs/)).toHaveCount(0);
});

test("UTXO mode turned off on the UTXO tab leads back to the assets", async ({
  page,
}) => {
  await open(page, { utxo: FRAGMENTED, isModeOn: true });
  await tab(page, "UTXO").click();
  await expect(page.getByTestId("kas-row")).toHaveCount(0);
  await button(page, "What is a UTXO?").click();
  await modeSwitch(page).click();
  await page.keyboard.press("Escape");
  await expect(tab(page, "UTXO")).toHaveCount(0);
  await expect(tab(page, "Assets")).toHaveClass(/text-cyan-500/);
  await expect(page.getByTestId("kas-row")).toBeVisible();
});

test("the settings row follows Experimental features and opens the intro once", async ({
  page,
}) => {
  const errors = await open(page, { route: "/settings" });
  await expect(page.getByText("Experimental features")).toBeVisible();
  // the screen UTXO mode replaced has no way in any more
  await expect(page.getByText(/optimize/i)).toHaveCount(0);
  const row = (await modeSwitch(page).locator("..").boundingBox())!;
  // the list scrolls instead of squeezing it
  expect(row.height).toBe(62);
  const above = (await page.getByText("Experimental features").boundingBox())!;
  // the very next row
  expect(row.y).toBeGreaterThan(above.y);
  expect(row.y - above.y).toBeLessThan(90);
  await modeSwitch(page).click();
  await expect(page.getByText("UTXO mode is on")).toBeVisible();
  await button(page, "Close").click();
  await expect(modeSwitch(page)).toBeChecked();
  expect(errors).toEqual([]);
});

test("UTXO mode clicked before the settings have loaded: nothing is saved, no intro", async ({
  page,
}) => {
  const errors = await open(page, {
    route: "/settings",
    isSettingsLoading: true,
  });
  await modeSwitch(page).click();
  // the intro would be there by now
  await page.waitForTimeout(300);
  await expect(page.getByText("UTXO mode is on")).toHaveCount(0);
  await expect(modeSwitch(page)).not.toBeChecked();

  await page.evaluate(() =>
    (window as unknown as { __loadSettings: () => void }).__loadSettings(),
  );
  await expect(modeSwitch(page)).not.toBeChecked();
  await modeSwitch(page).click();
  await expect(page.getByText("UTXO mode is on")).toBeVisible();
  await button(page, "Close").click();
  await expect(modeSwitch(page)).toBeChecked();
  expect(errors).toEqual([]);
});
