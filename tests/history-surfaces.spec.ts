import { expect, test, type Page } from "@playwright/test";
import { build } from "vite";
import http from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
// Never ./history-surfaces/stubs: it pulls repo modules (and their SVGs)
// that this Node loader cannot parse.
import {
  EVM_CHAIN,
  EVM_TOKEN,
  EVM_TOKEN_LOGO,
} from "./history-surfaces/constants";

// Every per-asset history renders through the shared HistoryList/HistoryRow/
// HistoryDetail. The harness in tests/history-surfaces mounts the four real
// surfaces over stubbed data sources, each answering the same six row shapes.

type Row = {
  title: string;
  line: string | null;
  amount: string | null;
  time: boolean;
  // Designed rows: a plain send / receive with a counterparty reads
  // "Sent to …" / "Received from …"; without one it keeps the bare title.
  party?: boolean;
};
// The designed sheet always shows the status: "Unconfirmed" when the source never said.
type Sheet = {
  row: number;
  status: string | null;
  // KRC-20 only: the Status row lists the tx steps in place of the status
  // pill, each with its done / pending word, in order.
  steps?: string[];
  // How many steps link to the explorer (only Revealed carries a href).
  stepLinks?: number;
  value: boolean;
  txid: boolean;
  explorer: boolean;
};
type Surface = {
  key: string;
  route: string;
  rows: Row[];
  sheets: Sheet[];
  // The screen passes getRowExtras: logo, title, date, amount with its symbol.
  designed?: boolean;
  // Designed rows with an amount carry a fiat value: the fiat line is required.
  fiat?: boolean;
  // The token logo the row must show, when the harness pins one.
  logo?: string;
  kasplexBadge?: boolean;
};

const row = (
  title: string,
  line: string | null,
  amount: string | null,
  time = true,
): Row => ({ title, line, amount, time });

// A designed row: line 1 the title and the amount with its symbol, line 2 the
// date ("12 Nov｜11:04") and the fiat value. `party`: the record has a
// counterparty, so a send / receive title names it. `time` false: no date line.
const designedRow = (
  title: string,
  amount: string | null,
  { party = false, time = true }: { party?: boolean; time?: boolean } = {},
): Row => ({ title, line: null, amount, time, party });

// Fixture order per tests/history-surfaces/stubs.tsx: out, in, self, no
// amount, no time, no counterparty. KAS cannot lack an amount and KCC-20
// cannot lack a time; those shapes are absent from their lists.
const SURFACES: Surface[] = [
  {
    key: "kas",
    route: "/kas",
    rows: [
      designedRow("Sent", "-250", { party: true }),
      designedRow("Received", "+100", { party: true }),
      // Self shows the own outputs that came back, never the fee-only net.
      designedRow("Self transfer", "100"),
      designedRow("Received", "+5", { party: true, time: false }),
      designedRow("Sent", "-30"),
    ],
    designed: true,
    fiat: true,
    sheets: [
      { row: 0, status: "Finalized", value: true, txid: true, explorer: true },
    ],
  },
  {
    key: "krc20",
    route: "/krc20/KASPY",
    rows: [
      designedRow("Sent", "-1", { party: true }),
      designedRow("Received", "+2.5", { party: true }),
      designedRow("Self transfer", "1"),
      designedRow("Received", null, { party: true }),
      designedRow("Received", "+1", { party: true, time: false }),
      designedRow("Sent", "-1"),
    ],
    designed: true,
    sheets: [
      {
        row: 0,
        status: null,
        steps: ["Committed, done", "Revealed, done"],
        stepLinks: 1,
        value: false,
        txid: true,
        explorer: true,
      },
      // No hash: nothing to copy, nowhere to link, no step proven.
      {
        row: 5,
        status: null,
        steps: ["Committed, pending", "Revealed, pending"],
        stepLinks: 0,
        value: false,
        txid: false,
        explorer: false,
      },
    ],
  },
  {
    key: "kcc20",
    route: "/kcc20",
    rows: [
      designedRow("Sent", "-2.5", { party: true }),
      designedRow("Received", "+1", { party: true }),
      designedRow("Self transfer", "0.5"),
      designedRow("Sent", null, { party: true }),
      designedRow("Received", "+0.7"),
    ],
    designed: true,
    sheets: [
      {
        row: 0,
        status: "Unconfirmed",
        value: false,
        txid: true,
        explorer: true,
      },
    ],
  },
  {
    // The real EVM KAS screen: KAS logo on its L2 badge, one tx per row.
    key: "evm-kas",
    kasplexBadge: true,
    route: `/evm-kas/${EVM_CHAIN}`,
    rows: [
      designedRow("Sent", "-1.5", { party: true }),
      designedRow("Received", "+1.5", { party: true }),
      designedRow("Self transfer", "0.5"),
      designedRow("Contract deploy", null),
      designedRow("Received", "+1.5", { party: true, time: false }),
      designedRow("Received", "+1.5"),
    ],
    designed: true,
    sheets: [
      { row: 0, status: "Finalized", value: false, txid: true, explorer: true },
    ],
  },
  {
    // The real ERC-20 screen: the token's own image on its L2 badge.
    key: "erc20",
    kasplexBadge: true,
    route: `/erc20/${EVM_CHAIN}/${EVM_TOKEN}`,
    rows: [
      designedRow("Sent", "-1.5", { party: true }),
      designedRow("Received", "+1.5", { party: true }),
      designedRow("Self transfer", "0.5"),
      designedRow("Contract deploy", null),
      designedRow("Received", "+1.5", { party: true, time: false }),
      designedRow("Received", "+1.5"),
    ],
    designed: true,
    logo: EVM_TOKEN_LOGO,
    sheets: [
      { row: 0, status: "Finalized", value: false, txid: true, explorer: true },
    ],
  },
  {
    key: "evm",
    route: "/evm",
    rows: [
      row("Sent", "To 0x222222...22222", "-1.5 KAS"),
      row("Received", "From 0x222222...22222", "+1.5 KAS"),
      row("Self transfer", null, "0.5 KAS"),
      row("Contract deploy", null, null),
      row("Received", "From 0x222222...22222", "+1.5 KAS", false),
      row("Received", null, "+1.5 KAS"),
    ],
    sheets: [
      { row: 0, status: "Finalized", value: false, txid: true, explorer: true },
    ],
  },
];

let base: string;
let server: http.Server;

test.beforeAll(async () => {
  const outDir = path.join(tmpdir(), `kastle-history-surfaces-${process.pid}`);
  // vite.build sets NODE_ENV=production in the worker; restore it for the
  // React specs that run after in the same worker.
  const nodeEnv = process.env.NODE_ENV;
  try {
    await build({
      configFile: path.resolve("tests/history-surfaces/vite.config.mjs"),
      build: { outDir },
      logLevel: "warn",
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

async function open(page: Page, route: string, query = "") {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 500, height: 800 });
  await page.goto(
    `${base}/?route=${encodeURIComponent(route)}${query ? `&${query}` : ""}`,
  );
  return errors;
}

async function shoot(page: Page, name: string) {
  const file = test.info().outputPath(name);
  await page.screenshot({ path: file, fullPage: true });
  console.log(`PNG ${file}`);
}

// A history row: a button with the growing title column, which both the
// legacy row (direction circle) and the designed row (logo) have.
const rowsOf = (page: Page) =>
  page.locator("#popup button:has(> div.flex-grow)");

for (const [i, s] of SURFACES.entries()) {
  test(`${s.key}: rows render the shared shape, sheet shows only what is known`, async ({
    page,
  }) => {
    const errors = await open(page, s.route);
    const rows = rowsOf(page);
    await expect(rows).toHaveCount(s.rows.length);

    const read = await rows.evaluateAll((bs) =>
      bs.map((b) => {
        const [circle, left, right] = [...b.children] as HTMLElement[];
        const imgs = [...circle.querySelectorAll("img")];
        return {
          circleSvg: !!circle.querySelector("svg"),
          imgs: b.querySelectorAll("img").length,
          // AssetImage: the token circle's image, then the corner badge.
          logoSrc: imgs.find((i) => !i.classList.contains("absolute"))?.src,
          badgeSrc: imgs.find((i) => i.classList.contains("absolute"))?.src,
          left: [...left.children].map((c) => c.textContent ?? ""),
          leftGrow: left.classList.contains("flex-grow"),
          rightClass: right?.className ?? "",
          right: [...(right?.children ?? [])].map((c) => c.textContent ?? ""),
          // Designed row: a two-line grid. Cells by position, null when absent.
          cells: {
            title: left.querySelector(".col-start-1.row-start-1")?.textContent,
            amount: left.querySelector(".col-start-2.row-start-1")?.textContent,
            date: left.querySelector(".col-start-1.row-start-2")?.textContent,
            fiat: left.querySelector(".col-start-2.row-start-2")?.textContent,
          },
        };
      }),
    );

    const badge = await page.evaluate(
      () =>
        new URL(
          (window as unknown as { __kasplexBadge: string }).__kasplexBadge,
          location.href,
        ).href,
    );
    for (const [n, want] of s.rows.entries()) {
      const got = read[n];
      const at = `${s.key} row ${n}`;
      if (s.designed) {
        // Token logo with its chain badge in place of the direction circle.
        expect(got.circleSvg, at).toBe(false);
        expect(got.badgeSrc, at).toMatch(/^(data:image|http)/);
        // On the EVM screens: the Kasplex mark the harness entry resolved.
        if (s.kasplexBadge) expect(got.badgeSrc, at).toBe(badge);
        expect(got.logoSrc, at).toMatch(/^(data:image|http)/);
        if (s.logo) expect(got.logoSrc, at).toBe(s.logo);
      } else {
        // The direction circle, never a logo or the family's old markup.
        expect(got.circleSvg, at).toBe(true);
        expect(got.imgs, at).toBe(0);
      }
      expect(got.leftGrow, at).toBe(true);
      if (s.designed) {
        // Line 1: the title (naming the counterparty on a send / receive that
        // has one) and the amount with its symbol. Line 2: the date and fiat.
        const verb = want.title === "Sent" ? "to" : "from";
        if (want.party)
          expect(got.cells.title, at).toMatch(
            new RegExp(`^${want.title} ${verb} \\S`),
          );
        else expect(got.cells.title, at).toBe(want.title);
        if (want.amount !== null) {
          const esc = want.amount.replace(/[+.]/g, "\\$&");
          expect(got.cells.amount, at).toMatch(new RegExp(`^${esc} \\S`));
        } else expect(got.cells.amount ?? null, at).toBeNull();
        if (want.time)
          expect(got.cells.date, at).toMatch(
            /^\d{1,2} [A-Z][a-z]{2,3}( \d{4})?｜\d{2}:\d{2}$/,
          );
        else expect(got.cells.date ?? null, at).toBeNull();
        // A record with a fiat value must show it; one without shows nothing.
        const hasFiat = !!s.fiat && want.amount !== null;
        if (hasFiat) expect(got.cells.fiat, at).toMatch(/^≈ \$[\d,.]+ USD$/);
        else expect(got.cells.fiat ?? null, at).toBeNull();
        continue;
      }
      expect(got.left, at).toEqual(
        want.line === null ? [want.title] : [want.title, want.line],
      );
      expect(got.rightClass, at).toContain("items-end");
      // Amount over time, both in the right-hand column.
      const expected = [
        ...(want.amount === null ? [] : [want.amount]),
        ...(want.time ? ["time"] : []),
      ];
      expect(got.right.length, at).toBe(expected.length);
      if (want.amount !== null) expect(got.right[0], at).toBe(want.amount);
      if (want.time) {
        const time = got.right[got.right.length - 1];
        expect(time, at).toMatch(/^[A-Z][a-z]{2} \d{1,2}, \d{4}, /);
        expect(time, at).not.toContain("≈");
      }
      // No placeholder where the amount is unknown.
      if (want.amount === null)
        for (const t of got.right) expect(t, at).not.toMatch(/^[-–—0]$|^0 /);
    }
    await expect(page.locator("#popup")).not.toContainText("No history yet.");
    await shoot(page, `0${i + 1}-${s.key}-history.png`);

    for (const sh of s.sheets) {
      await rows.nth(sh.row).click();
      const dialog = page.getByRole("dialog");
      await expect(
        dialog.getByRole("heading", { name: "TX Hash" }),
      ).toBeVisible();
      const time = await dialog
        .getByRole("heading", { name: "TX Hash" })
        .evaluate((h) => h.nextElementSibling?.textContent ?? "");
      expect(time).not.toContain("≈");
      const labels = await dialog
        .locator("div.justify-between > span:first-child")
        .allTextContents();
      // Designed sheet order: Status, Amount, Value, To / From, TX ID; each
      // row only when the record has it.
      const want = s.rows[sh.row];
      const partyLabel =
        s.designed && want.party
          ? want.title === "Received"
            ? "From"
            : "To"
          : null;
      expect(labels, `${s.key} sheet ${sh.row}`).toEqual([
        "Status",
        ...(s.designed && want.amount !== null ? ["Amount"] : []),
        ...(sh.value ? ["Value"] : []),
        ...(partyLabel ? [partyLabel] : []),
        ...(sh.txid ? ["TX ID"] : []),
      ]);
      if (sh.status) await expect(dialog).toContainText(sh.status);
      const steps = dialog.getByRole("listitem");
      if (sh.steps) {
        await expect(steps).toHaveText(sh.steps);
        // The steps replace the pill: no record status word beside them.
        await expect(dialog).not.toContainText(
          /Finalized|Pending|Failed|Unconfirmed/,
        );
        await expect(
          dialog.getByRole("link", { name: /on explorer$/ }),
        ).toHaveCount(sh.stepLinks ?? 0);
      } else {
        await expect(steps).toHaveCount(0);
      }
      if (sh.value) await expect(dialog).toContainText("≈ $");
      await expect(
        dialog.getByRole("button", { name: "View on Explorer" }),
      ).toHaveCount(sh.explorer ? 1 : 0);
      if (s.key === "kcc20") await shoot(page, "05-detail-kcc20.png");
      if (s.key === "kas") await shoot(page, "06-detail-kas-value.png");
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });

  test(`${s.key}: "No history yet." only when nothing is in flight and no page remains`, async ({
    page,
  }) => {
    const errors = await open(page, s.route, "state=empty");
    await expect(page.locator("#popup")).toContainText("No history yet.");
    await expect(rowsOf(page)).toHaveCount(0);
    if (s.key === "kas") await shoot(page, "07-empty.png");

    // A page remains: a spinner, not an empty verdict.
    await open(page, s.route, "state=more");
    await expect(page.getByRole("status", { name: "loading" })).toBeVisible();
    await expect(page.locator("#popup")).not.toContainText("No history yet.");

    // Page 1 in flight.
    await open(page, s.route, "state=loading");
    await expect(page.getByRole("status", { name: "loading" })).toBeVisible();
    await expect(page.locator("#popup")).not.toContainText("No history yet.");
    if (s.key === "kas") await shoot(page, "08-loading.png");
    expect(errors).toEqual([]);
  });
}

// The token page hides the ticker, but "base units" is not a ticker: without
// it an unscaled 100,000,000 reads as 100 million whole tokens.
test("krc20: unknown decimals keep the base-units label on the token page", async ({
  page,
}) => {
  const errors = await open(page, "/krc20/RAW");
  const rows = rowsOf(page);
  await expect(rows).toHaveCount(6);
  // Row 5: in from BOB, default amt "100000000".
  await expect(rows.nth(4)).toContainText("+100,000,000 base units");
  expect(errors).toEqual([]);
});

// React Router keeps a route element mounted across a param change, so the
// list's paging state (empty-page streak, phase) must be reset by its key.
test("krc20: the sheet's Status row shows Committed and Revealed, done only when the op proves them", async ({
  page,
}) => {
  const errors = await open(page, "/krc20/KASPY");
  const rows = rowsOf(page);
  await expect(rows).toHaveCount(6);
  const dialog = page.getByRole("dialog");
  const readSteps = async (n: number) => {
    await rows.nth(n).click();
    await expect(dialog).toBeVisible();
    const steps = await dialog.locator("li").evaluateAll((lis) =>
      lis.map((li) => ({
        label: li.textContent ?? "",
        isDone: /check/.test(
          li.querySelector("svg")?.getAttribute("class") ?? "",
        ),
        href: li.querySelector("a")?.getAttribute("href") ?? null,
      })),
    );
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    return steps;
  };

  // Revealed: both steps done, Revealed links to the reveal on the explorer.
  const revealed = await readSteps(0);
  expect(revealed.map((l) => [l.label, l.isDone])).toEqual([
    ["Committed, done", true],
    ["Revealed, done", true],
  ]);
  expect(revealed[0].href).toBeNull();
  expect(revealed[1].href).toMatch(/^https?:\/\/.+[0-9a-f]{16}/);

  // No hash: nothing on chain, so neither step is done and nothing links.
  const unknown = await readSteps(5);
  expect(unknown.map((l) => [l.label, l.isDone, l.href])).toEqual([
    ["Committed, pending", false, null],
    ["Revealed, pending", false, null],
  ]);
  expect(errors).toEqual([]);
});

test("krc20: switching ticker remounts the list, a capped source never caps the next", async ({
  page,
}) => {
  const errors = await open(page, "/krc20/KASPY", "state=pager");
  const loadMore = page.getByRole("button", { name: "Load more" });
  const pages = () =>
    page.evaluate(
      () =>
        (window as unknown as { __pagesRequested: number }).__pagesRequested,
    );
  // Three empty pages in a row cap auto-paging behind the button.
  await expect(loadMore).toBeVisible();
  expect(await pages()).toBe(3);

  await page.evaluate(() =>
    (
      window as unknown as { __harnessNavigate: (to: string) => void }
    ).__harnessNavigate("/krc20/NACHO"),
  );
  // A fresh list pages on its own again: without the key the stale streak
  // keeps the button up and no request is ever made.
  await expect.poll(pages).toBe(6);
  await expect(loadMore).toBeVisible();
  expect(errors).toEqual([]);
});

// A source that serves a cached page flips no flag and adds no row; without
// the stall escape the request never ends and the list spins forever.
test("evm: a request that changes nothing ends at Load more, not a stuck spinner", async ({
  page,
}) => {
  const errors = await open(page, "/evm", "state=stall");
  const pages = () =>
    page.evaluate(
      () =>
        (window as unknown as { __pagesRequested: number }).__pagesRequested,
    );
  await expect(page.getByRole("button", { name: "Load more" })).toBeVisible({
    timeout: 15_000,
  });
  expect(await pages()).toBe(3);
  expect(errors).toEqual([]);
});

test("kas: an open sheet follows its record through a refresh", async ({
  page,
}) => {
  const errors = await open(page, "/kas", "state=refresh");
  await rowsOf(page).nth(0).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Pending");
  await page.evaluate(() =>
    (window as unknown as { __finalize: () => void }).__finalize(),
  );
  await expect(dialog).toContainText("Finalized");
  await expect(dialog).not.toContainText("Pending");
  expect(errors).toEqual([]);
});

test("kas: what this wallet combined reads Combined UTXOs, with its fee", async ({
  page,
}) => {
  const errors = await open(page, "/kas", "state=combine");
  const cell = (row: number, at: string) => rowsOf(page).nth(row).locator(at);
  for (const [row, amount] of [
    [1, "500.00 KAS"],
    [2, "100.002742 KAS"],
  ] as const) {
    await expect(cell(row, ".col-start-1.row-start-1")).toHaveText(
      "Combined UTXOs",
    );
    await expect(cell(row, ".col-start-2.row-start-1")).toHaveText(amount);
    await expect(cell(row, ".col-start-2.row-start-2")).toHaveText(
      "Fee 0.002742 KAS",
    );
  }
  // its neighbours are what they were
  await expect(cell(0, ".col-start-1.row-start-1")).toHaveText(/^Sent to /);
  await expect(cell(4, ".col-start-1.row-start-1")).toHaveText("Sent");

  // the sheet of the one the chain data calls received
  await rowsOf(page).nth(1).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("500");
  await expect(dialog).not.toContainText("Received");
  // read once, not at every render
  expect(
    await page.evaluate(
      () => (window as unknown as { __combineReads: number }).__combineReads,
    ),
  ).toBeLessThanOrEqual(2);
  expect(errors).toEqual([]);
});

test("kas: combine records that cannot be read: the rows show, and the warning names no address", async ({
  page,
}) => {
  const warnings: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "warning") warnings.push(message.text());
  });
  const errors = await open(page, "/kas", "state=combine-unreadable");
  await expect(rowsOf(page).first()).toBeVisible();
  await expect
    .poll(() => warnings.filter((text) => text.includes("the combines")))
    .toEqual(["Could not read the combines Error: no records of [ADDRESS]"]);
  expect(errors).toEqual([]);
});

test("kas: a combine recorded after its row is on screen renames it", async ({
  page,
}) => {
  const errors = await open(page, "/kas", "state=combine-late");
  const call = (name: string) =>
    page.evaluate(
      (n) => (window as unknown as Record<string, () => unknown>)[n](),
      name,
    );
  const title = (row: number) =>
    rowsOf(page).nth(row).locator(".col-start-1.row-start-1");
  // what the chain data calls the two
  await expect(title(1)).toHaveText(/^Received/);
  await expect(page.getByText("Combined UTXOs")).toHaveCount(0);
  expect(await call("__combineWatchers")).toBe(1);

  // the full tab stores its records; the newest transaction stays the same one
  await call("__recordCombines");
  await expect(title(1)).toHaveText("Combined UTXOs");
  await expect(title(2)).toHaveText("Combined UTXOs");
  await expect(title(0)).toHaveText(/^Sent to /);

  await page.evaluate(() =>
    (
      window as unknown as { __harnessNavigate: (to: string) => void }
    ).__harnessNavigate("/krc20/KASPY"),
  );
  await expect.poll(() => call("__combineWatchers")).toBe(0);
  expect(errors).toEqual([]);
});
