import { expect, test, type Page } from "@playwright/test";
import { build } from "vite";
import http from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { HarnessConfig, HarnessState } from "./utxo-combine/stubs";

// The real UTXO screens, hooks, engine and WASM, built by
// tests/utxo-combine/vite.config.mjs, over a stub wallet and a stub node that
// keeps the UTXO set.

const KAS = 100_000_000;
// what the network asks for one transaction with 2 inputs and 1 output
const FEE_OF_TWO = "0.002742 KAS";

let base: string;
let server: http.Server;

test.beforeAll(async () => {
  const outDir = path.join(tmpdir(), `kastle-utxo-combine-${process.pid}`);
  // vite.build sets NODE_ENV=production in this worker; keep it for React.
  const env = process.env.NODE_ENV;
  await build({
    configFile: path.resolve("tests/utxo-combine/vite.config.mjs"),
    build: { outDir },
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
          ".wasm": "application/wasm",
          ".svg": "image/svg+xml",
        }[path.extname(file)] ?? "text/html",
    });
    res.end(readFileSync(file));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
test.afterAll(() => server?.close());

/** Opens the harness; the returned list fills with uncaught page errors. */
async function open(page: Page, config: HarnessConfig, route = "/utxo") {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript((value) => {
    window.__utxoConfig = value;
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text: string) => {
          (window as unknown as { __clip: string }).__clip = text;
        },
      },
    });
  }, config);
  await page.goto(`${base}/?route=${encodeURIComponent(route)}`);
  return errors;
}

// bigints do not cross to the test: only what the tests read does
const state = (page: Page) =>
  page.evaluate(() => {
    const { utxos, ...rest } = window.__utxo.state();
    return { ...rest, utxoCount: utxos.length };
  });
const update = (
  page: Page,
  patch: Omit<Partial<HarnessState>, "node" | "utxos"> & {
    node?: Partial<HarnessState["node"]>;
  },
) => page.evaluate((p) => window.__utxo.update(p), patch);
const addresses = (page: Page) => page.evaluate(() => window.__utxo.addresses);
const clipboard = (page: Page) =>
  page.evaluate(() => (window as unknown as { __clip?: string }).__clip ?? "");
const stored = (page: Page, key: string) =>
  page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k) ?? "[]") as unknown[],
    key,
  );
const combineRecords = (page: Page) =>
  stored(page, "local:utxo_combine_history") as Promise<
    { txid: string; combinedCount: number }[]
  >;
const inFlight = (page: Page) =>
  stored(page, "session:utxo-in-flight") as Promise<
    { key: string; state: string }[]
  >;

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
/** UTXO rows showing `text`: their amount, or a status badge. */
const rows = (page: Page, text: string | RegExp) =>
  page.getByRole("checkbox").filter({ hasText: text });
const selectAll = (page: Page) =>
  page.getByRole("checkbox", { name: "Select all UTXOs", exact: true });
const summary = (page: Page, label: string) =>
  page.getByText(label, { exact: true }).locator("../..");

async function review(page: Page) {
  await expect(button(page, "Review")).toBeEnabled();
  await button(page, "Review").click();
  await expect(button(page, "Combine")).toBeEnabled();
}
async function reviewAll(page: Page) {
  await selectAll(page).click();
  await review(page);
}

test.describe("full tab", () => {
  test("the list shows every address, total and status; what cannot be combined cannot be ticked", async ({
    page,
  }) => {
    const errors = await open(page, {
      isLegacy: true,
      utxos: [
        { count: 3, sompi: 2.5 * KAS },
        { count: 1, sompi: 4 * KAS, daa: 9_999_995 },
        { count: 1, sompi: 7 * KAS, daa: 9_999_900, isCoinbase: true },
        { count: 2, sompi: 1 * KAS, key: 1 },
        // token state is not the user's KAS: not listed, not counted
        { count: 2, sompi: 0.2 * KAS, covenantId: "ab".repeat(32) },
      ],
    });
    await expect(
      page.getByText("Total: 7 UTXOs · 20.50 KAS", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/ · 5 UTXOs$/)).toBeVisible();
    await expect(page.getByText(/ · 2 UTXOs$/)).toBeVisible();
    await expect(page.getByText("18.50 KAS", { exact: true })).toBeVisible();
    await expect(page.getByText("Account 0")).toBeVisible();
    // 9,000,000 DAA scores ago, ten a second
    await expect(rows(page, "2.50 KAS").first()).toContainText(
      "≈ $1.25 · Nov 21",
    );

    for (const [amount, badge] of [
      ["4.00 KAS", "Pending"],
      ["7.00 KAS", "Maturing"],
    ]) {
      const row = rows(page, amount);
      await expect(row).toContainText(badge);
      await expect(row).toHaveAttribute("aria-disabled", "true");
      // Playwright will not click a disabled row unless told to
      await row.click({ force: true });
      await expect(row).toHaveAttribute("aria-checked", "false");
    }
    await selectAll(page).click();
    await expect(page.getByText("5 UTXOs selected")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("one UTXO is not enough; two are estimated, then can be reviewed", async ({
    page,
  }) => {
    await open(page, { utxos: [{ count: 4, sompi: 2 * KAS }] });
    await rows(page, "2.00 KAS").nth(0).click();
    await expect(page.getByText("1 UTXO selected")).toBeVisible();
    await expect(page.getByText("Select at least 2 UTXOs")).toBeVisible();
    await expect(button(page, "Review")).toBeDisabled();

    await rows(page, "2.00 KAS").nth(1).click();
    await expect(page.getByText("Estimating fee…")).toBeVisible();
    await expect(button(page, "Review")).toBeDisabled();
    await expect(page.getByText("4.00 KAS · ≈ $2.00")).toBeVisible();
    await expect(button(page, "Review")).toBeEnabled();
  });

  test("UTXOs worth less than their fee cannot be reviewed", async ({
    page,
  }) => {
    await open(page, {
      utxos: [
        { count: 2, sompi: 100_000 },
        { count: 1, sompi: 2 * KAS },
      ],
    });
    await rows(page, "0.001 KAS").nth(0).click();
    await rows(page, "0.001 KAS").nth(1).click();
    const hint = page.getByText("Fee is higher than the amount");
    await expect(hint).toHaveClass(/text-red-500/);
    await expect(button(page, "Review")).toBeDisabled();
    // a UTXO that pays for them makes the combine possible
    await rows(page, "2.00 KAS").click();
    await expect(hint).toHaveCount(0);
    await expect(button(page, "Review")).toBeEnabled();
  });

  test("the review shows the plan's own numbers, and Back keeps ticks and sort", async ({
    page,
  }) => {
    await open(page, {
      utxos: [
        { count: 1, sompi: 0.5 * KAS },
        { count: 10, sompi: 5 * KAS },
        { count: 1, sompi: 0.3 * KAS },
      ],
    });
    await button(page, "Sort").click();
    await page.getByText("Smallest", { exact: true }).click();
    await rows(page, "0.30 KAS").click();
    await rows(page, "0.50 KAS").click();
    await review(page);

    await expect(
      page.getByText("2 UTXOs into 1", { exact: true }),
    ).toBeVisible();
    const [own] = await addresses(page);
    await expect(page.getByText(own, { exact: true })).toBeVisible();
    await expect(summary(page, "Amount")).toContainText("0.80 KAS");
    await expect(summary(page, "UTXOs in wallet")).toContainText("12 → 11");
    await expect(summary(page, "UTXOs in wallet")).toContainText(
      "1 fewer after this",
    );
    await expect(summary(page, "Est. Fee")).toContainText(FEE_OF_TWO);
    await expect(summary(page, "Change to your balance")).toContainText(
      `-${FEE_OF_TWO}`,
    );
    await expect(page.getByText("links these addresses")).toHaveCount(0);
    await expect(page.getByText("on your Ledger")).toHaveCount(0);

    await button(page, "Raw Details").click();
    await expect(page.getByText("Inputs (2)")).toBeVisible();
    await expect(page.getByText("Outputs (1)")).toBeVisible();
    await expect(page.getByText("0.797258 KAS")).toBeVisible();

    await button(page, "Back").click();
    await expect(page.getByText("2 UTXOs selected")).toBeVisible();
    const amounts = page.getByRole("checkbox").filter({ hasText: " KAS" });
    await expect(amounts.nth(0)).toContainText("0.30 KAS");
    await expect(amounts.nth(0)).toHaveAttribute("aria-checked", "true");
    await expect(amounts.nth(1)).toContainText("0.50 KAS");
    await expect(amounts.nth(1)).toHaveAttribute("aria-checked", "true");
  });

  test("two addresses: the review says they get linked, and the account signs for both", async ({
    page,
  }) => {
    await open(page, {
      isLegacy: true,
      utxos: [
        { count: 1, sompi: 2 * KAS },
        { count: 2, sompi: 3 * KAS, key: 4 },
      ],
    });
    await reviewAll(page);
    await expect(
      page.getByText("Combining links these addresses publicly."),
    ).toBeVisible();
    await button(page, "Combine").click();
    await expect(page.getByText("Combined 3 UTXOs into 1")).toBeVisible();
    const { signed, submitted } = await state(page);
    expect(signed).toEqual([
      { isLegacy: true, isSelfSweep: true, inputCount: 3 },
    ]);
    expect(submitted).toHaveLength(1);
    expect(submitted[0].unsigned).toBe(0);
    // everything goes to the account's first address
    const [own] = await addresses(page);
    expect(submitted[0].outputs.map(({ address }) => address)).toEqual([own]);
  });

  test("combining two: the result, its explorer link and what is recorded", async ({
    page,
  }) => {
    const errors = await open(page, {
      utxos: [{ count: 2, sompi: 2 * KAS }],
    });
    await reviewAll(page);
    await button(page, "Combine").click();
    await expect(page.getByText("Combined 2 UTXOs into 1")).toBeVisible();

    const { signed, submitted, calls } = await state(page);
    // one address: the ordinary signing path, not the self-sweep
    expect(signed).toEqual([
      { isLegacy: false, isSelfSweep: false, inputCount: 2 },
    ]);
    expect(calls.submit).toBe(1);
    const [{ id, inputs, outputs }] = submitted;
    expect(outputs.map(({ sompi }) => sompi)).toEqual(["399725800"]);

    await button(page, "View in explorer").click();
    expect((await state(page)).openedTabs).toEqual([
      `https://explorer.kaspa.org/txs/${id}`,
    ]);
    const [own] = await addresses(page);
    expect(await combineRecords(page)).toEqual([
      {
        txid: id,
        networkId: "mainnet",
        address: own,
        combinedCount: 2,
        amountSompi: "400000000",
        feeSompi: "274200",
        at: expect.any(Number),
      },
    ]);
    const sent = await inFlight(page);
    expect(sent.map(({ key }) => key).sort()).toEqual([...inputs].sort());
    expect(new Set(sent.map((entry) => entry.state))).toEqual(
      new Set(["submitted"]),
    );
    await button(page, "Back to extension").click();
    expect((await state(page)).reopenedPopup).toBe(1);
    expect(errors).toEqual([]);
  });

  test("combining 200 counts through its three transactions without reading the node", async ({
    page,
  }) => {
    await open(page, { utxos: [{ count: 200, sompi: 1 * KAS }] });
    await reviewAll(page);
    await expect(page.getByText("200 UTXOs into 3")).toBeVisible();
    const before = (await state(page)).calls;
    // each transaction is held at the signer until its step has been seen
    for (const nth of [1, 2, 3]) {
      await update(page, { holdSignAt: nth });
      if (nth === 1) await button(page, "Combine").click();
      await expect(button(page, `Combining (${nth}/3)…`)).toBeDisabled();
      await expect
        .poll(async () => (await state(page)).signed.length)
        .toBe(nth);
    }
    await update(page, { holdSignAt: undefined });
    await expect(page.getByText("Combined 200 UTXOs into 3")).toBeVisible();

    const { calls, submitted, utxoCount } = await state(page);
    expect(calls).toEqual({ ...before, submit: 3 });
    expect(utxoCount).toBe(3);
    expect(new Set(submitted.flatMap(({ inputs }) => inputs)).size).toBe(200);
    expect((await combineRecords(page)).map(({ txid }) => txid)).toEqual(
      submitted.map(({ id }) => id),
    );
    const [own] = await addresses(page);
    await button(page, "View in explorer").click();
    expect((await state(page)).openedTabs).toEqual([
      `https://explorer.kaspa.org/addresses/${own}`,
    ]);
  });

  test("a node that never answers: an error after 20 s, and what was sent stays out of the next try", async ({
    page,
  }) => {
    await page.clock.install();
    await open(page, {
      utxos: [{ count: 100, sompi: 1 * KAS }],
      node: { hangFrom: 1 },
    });
    await reviewAll(page);
    await button(page, "Combine").click();
    await expect.poll(async () => (await state(page)).calls.submit).toBe(1);
    await page.clock.fastForward(21_000);
    await expect(page.getByText("UTXOs not combined")).toBeVisible();

    await button(page, "Copy logs").click();
    const text = await clipboard(page);
    expect(JSON.parse(text)).toMatchObject({
      flow: "utxo-combine-combine",
      surface: "tab",
      stage: "combine:ended",
      stopReason: "first-failure",
      total: 2,
      submitted: 0,
      rejected: 0,
      unconfirmed: 1,
      submitTimeouts: 1,
      selectedCount: 100,
    });
    const { submitted } = await state(page);
    const [own] = await addresses(page);
    expect(text).not.toContain(own.slice(6, 30));
    for (const secret of [
      submitted[0].id,
      ...submitted[0].inputs.map((key) => key.split(":")[0]),
    ]) {
      expect(text).not.toContain(secret);
    }

    await update(page, { node: { hangFrom: undefined } });
    await button(page, "Try again").click();
    await expect(page.getByText("50 UTXOs into 1")).toBeVisible();
    await button(page, "Back").click();
    await expect(rows(page, "In use")).toHaveCount(50);
    await expect(rows(page, "In use").first()).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expect(page.getByText("50 UTXOs selected")).toBeVisible();
    await review(page);
    await button(page, "Combine").click();
    await expect(page.getByText("Combined 50 UTXOs into 1")).toBeVisible();
    const again = (await state(page)).submitted[1].inputs;
    expect(again.filter((k) => submitted[0].inputs.includes(k))).toEqual([]);
  });

  test("the connection drops after two of three: both are recorded, and Try again finishes the rest", async ({
    page,
  }) => {
    await open(page, {
      utxos: [{ count: 200, sompi: 1 * KAS }],
      node: { dropAfter: 2 },
    });
    await reviewAll(page);
    await button(page, "Combine").click();
    await expect(page.getByText("UTXOs not combined")).toBeVisible();
    const { submitted } = await state(page);
    expect(submitted).toHaveLength(2);
    expect((await combineRecords(page)).map(({ txid }) => txid)).toEqual(
      submitted.map(({ id }) => id),
    );
    await button(page, "Copy logs").click();
    expect(JSON.parse(await clipboard(page))).toMatchObject({
      flow: "utxo-combine-combine",
      total: 3,
      submitted: 2,
    });

    await update(page, { node: { isConnected: true, dropAfter: undefined } });
    const left = 200 - submitted.flatMap(({ inputs }) => inputs).length;
    await button(page, "Try again").click();
    await expect(page.getByText(`${left} UTXOs into 1`)).toBeVisible();
    await button(page, "Combine").click();
    await expect(page.getByText(`Combined ${left} UTXOs into 1`)).toBeVisible();
    // the three combined ones are all the wallet holds
    expect((await state(page)).utxoCount).toBe(3);
  });

  test("a rejected first transaction ends the combine", async ({ page }) => {
    await open(page, {
      utxos: [{ count: 200, sompi: 1 * KAS }],
      node: { rejectAt: 1 },
    });
    await reviewAll(page);
    await button(page, "Combine").click();
    await expect(page.getByText("UTXOs not combined")).toBeVisible();
    expect((await state(page)).calls.submit).toBe(1);
    // nothing left the wallet: nothing to name in the history, nothing in use
    expect(await combineRecords(page)).toEqual([]);
    expect(await inFlight(page)).toEqual([]);
    await button(page, "Try again").click();
    await expect(page.getByText("200 UTXOs into 3")).toBeVisible();
  });

  test("Back before anything is sent returns to the review, ready", async ({
    page,
  }) => {
    await open(page, { utxos: [{ count: 200, sompi: 1 * KAS }] });
    await reviewAll(page);
    await update(page, { holdSignAt: 1 });
    await button(page, "Combine").click();
    await expect(button(page, "Combining (1/3)…")).toBeDisabled();
    await button(page, "Back").click();
    await update(page, { holdSignAt: undefined });
    await expect(button(page, "Combine")).toBeEnabled();
    await expect(page.getByText("200 UTXOs into 3")).toBeVisible();
    const { calls, closed } = await state(page);
    expect(calls.submit).toBe(0);
    expect(closed).toBe(0);
    expect(await combineRecords(page)).toEqual([]);

    // still good to go
    await button(page, "Combine").click();
    await expect(page.getByText("Combined 200 UTXOs into 3")).toBeVisible();
  });

  test("Close before anything is sent closes the tab; later it stops the rest", async ({
    page,
  }) => {
    await open(page, { utxos: [{ count: 200, sompi: 1 * KAS }] });
    await reviewAll(page);
    await update(page, { holdSignAt: 1 });
    await button(page, "Combine").click();
    await expect.poll(async () => (await state(page)).signed.length).toBe(1);
    await button(page, "Close").click();
    await update(page, { holdSignAt: undefined });
    await expect.poll(async () => (await state(page)).closed).toBe(1);
    expect((await state(page)).calls.submit).toBe(0);

    // the stub tab stays: run again and close it after the first transaction
    await expect(button(page, "Combine")).toBeEnabled();
    await update(page, { holdSignAt: 3 });
    await button(page, "Combine").click();
    await expect.poll(async () => (await state(page)).signed.length).toBe(3);
    await button(page, "Close").click();
    await update(page, { holdSignAt: undefined });
    await expect(page.getByText("UTXOs not combined")).toBeVisible();
    const { calls, closed } = await state(page);
    expect(calls.submit).toBe(1);
    expect(closed).toBe(1);
    expect(await combineRecords(page)).toHaveLength(1);
  });

  test("Ledger: connect first, one approval per transaction, a refusal is an error", async ({
    page,
  }) => {
    await open(page, {
      isLedger: true,
      isLedgerConnected: false,
      utxos: [{ count: 200, sompi: 1 * KAS }],
    });
    await selectAll(page).click();
    await expect(button(page, "Review")).toBeEnabled();
    await button(page, "Review").click();
    await expect(page.getByTestId("ledger-connect")).toBeVisible();
    await button(page, "Back").click();
    await expect(page.getByText("200 UTXOs selected")).toBeVisible();
    await expect(button(page, "Review")).toBeEnabled();
    await button(page, "Review").click();
    await expect(page.getByTestId("ledger-connect")).toBeVisible();

    await update(page, { isLedgerConnected: true, refusesSign: true });
    await expect(
      page.getByText("3 transactions · 3 approvals on your Ledger"),
    ).toBeVisible();
    await button(page, "Combine").click();
    await expect(page.getByText("UTXOs not combined")).toBeVisible();
    expect((await state(page)).calls.submit).toBe(0);
    await button(page, "Copy logs").click();
    expect(JSON.parse(await clipboard(page))).toMatchObject({
      walletType: "ledger",
      stage: "combine:sign-submit",
      submitted: 0,
    });

    await update(page, { refusesSign: false });
    await button(page, "Try again").click();
    await expect(button(page, "Combine")).toBeEnabled();
    await button(page, "Combine").click();
    await expect(page.getByText("Combined 200 UTXOs into 3")).toBeVisible();
    const { submitted } = await state(page);
    expect(submitted.map(({ unsigned }) => unsigned)).toEqual([0, 0, 0]);
  });

  test("a failed read is an error, at the first load and at Review", async ({
    page,
  }) => {
    await open(page, {
      utxos: [{ count: 3, sompi: 1 * KAS }],
      node: { failsReads: true },
    });
    await expect(page.getByText("UTXOs not combined")).toBeVisible();
    await button(page, "Copy logs").click();
    const [own] = await addresses(page);
    const text = await clipboard(page);
    expect(JSON.parse(text)).toMatchObject({
      flow: "utxo-combine-plan",
      stage: "plan:utxo-query",
    });
    // the node's own error text names an address
    expect(text).not.toContain(own.slice(6, 30));

    await update(page, { node: { failsReads: false } });
    await button(page, "Try again").click();
    await expect(page.getByText("Total: 3 UTXOs · 3.00 KAS")).toBeVisible();

    // never planned from the list on screen: it may be spent by now
    await selectAll(page).click();
    await expect(button(page, "Review")).toBeEnabled();
    await update(page, { node: { failsReads: true } });
    await button(page, "Review").click();
    await expect(page.getByText("UTXOs not combined")).toBeVisible();
    await update(page, { node: { failsReads: false } });
    await button(page, "Try again").click();
    await expect(page.getByText("3 UTXOs into 1")).toBeVisible();
  });

  test("an empty wallet, and one with a single UTXO", async ({ page }) => {
    await open(page, { utxos: [] });
    await expect(page.getByText("No UTXOs yet")).toBeVisible();
    await expect(selectAll(page)).toHaveCount(0);

    const single = await page.context().newPage();
    await open(single, { utxos: [{ count: 1, sompi: 2 * KAS }] });
    await expect(single.getByText("1 UTXO", { exact: true })).toBeVisible();
    await expect(rows(single, "2.00 KAS")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expect(selectAll(single)).toHaveCount(0);
  });

  test("?select=small&raw=1 opens the review of the small UTXOs with the raw transaction", async ({
    page,
  }) => {
    const errors = await open(
      page,
      {
        isLegacy: true,
        utxos: [
          { count: 3, sompi: 0.4 * KAS },
          // not small, and not on the account's own address
          { count: 2, sompi: 1 * KAS },
          { count: 2, sompi: 0.2 * KAS, key: 1 },
        ],
      },
      "/utxo?select=small&raw=1",
    );
    await expect(page.getByText("3 UTXOs into 1")).toBeVisible();
    await expect(page.getByText("Inputs (3)")).toBeVisible();
    await button(page, "Copy raw transaction").click();
    const raw = JSON.parse(await clipboard(page));
    expect(raw.inputs).toHaveLength(3);
    expect(raw.outputs).toHaveLength(1);

    await button(page, "Back").click();
    await expect(page.getByText("3 UTXOs selected")).toBeVisible();
    await expect(page.getByText("1.20 KAS · ≈ $0.60")).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test.describe("popup", () => {
  const SMALL = { count: 12, sompi: 0.25 * KAS };
  const NOT_COMBINED = "UTXOs not combined";
  // a failure is announced as an alert
  const pill = (page: Page, text: string) =>
    page
      .getByRole(text === NOT_COMBINED ? "alert" : "status")
      .filter({ hasText: text });
  const home = (page: Page) => page.getByRole("heading", { name: "Home" });

  /** From Home to the review, as the banner does it. */
  async function openReview(page: Page, config: HarnessConfig) {
    const errors = await open(page, config, "/dashboard");
    // Home has read the UTXOs
    await expect(page.getByText(/^\d+ UTXOs · /)).toBeVisible();
    await button(page, "Combine small").click();
    await expect(button(page, "Combine")).toBeEnabled();
    return errors;
  }

  test("Home offers the combine, and stops once it is done", async ({
    page,
  }) => {
    const errors = await open(
      page,
      { utxos: [{ count: 100, sompi: 0.5 * KAS }] },
      "/dashboard",
    );
    await expect(page.getByText("Combine 100 small UTXOs")).toBeVisible();
    await expect(page.getByText("100 UTXOs · 50.00 KAS")).toBeVisible();
    await button(page, "Combine").click();
    await expect(page.getByText("100 small UTXOs into 2")).toBeVisible();
    await button(page, "Combine").click();
    await expect(page.getByText("100 UTXOs combined into 2")).toBeVisible();
    await expect(page.getByText(/^2 UTXOs · 49\.\d+ KAS$/)).toBeVisible();
    await button(page, "Done").click();
    await expect(page.getByText("Send fees lowered")).toHaveCount(0);
    await expect(page.getByText("Lower your send fees")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("Home reads the node again only when the balance changes", async ({
    page,
  }) => {
    await open(
      page,
      { utxos: [{ count: 100, sompi: 0.5 * KAS }] },
      "/dashboard",
    );
    const offer = page.getByText("Combine 100 small UTXOs");
    await expect(offer).toBeVisible();
    expect((await state(page)).calls.utxos).toBe(1);

    // the next open of the popup: from storage
    await page.reload();
    await expect(offer).toBeVisible();
    await page.waitForTimeout(2_000);
    expect((await state(page)).calls.utxos).toBe(0);

    // half of it is spent elsewhere: a send no longer costs that much
    await page.evaluate(() =>
      window.__utxo.update({ utxos: window.__utxo.state().utxos.slice(50) }),
    );
    await expect(page.getByText("50 UTXOs · 25.00 KAS")).toBeVisible();
    await expect(offer).toHaveCount(0);
    expect((await state(page)).calls.utxos).toBe(1);
  });

  test("the review shows the small UTXOs of the account's own address", async ({
    page,
  }) => {
    await openReview(page, {
      isLegacy: true,
      utxos: [
        SMALL,
        { count: 3, sompi: 1 * KAS },
        { count: 5, sompi: 0.1 * KAS, key: 2 },
      ],
    });
    await expect(
      page.getByText("12 small UTXOs into 1", { exact: true }),
    ).toBeVisible();
    await expect(summary(page, "Amount")).toContainText("3.00 KAS");
    // the wallet's count has every address in it
    await expect(summary(page, "UTXOs in wallet")).toContainText("20 → 9");
    await expect(page.getByText("links these addresses")).toHaveCount(0);

    await button(page, "Raw Details").click();
    expect((await state(page)).openedUtxoPages).toEqual([
      { select: "small", raw: true },
    ]);
    // one read by Home, one to plan
    expect((await state(page)).calls.utxos).toBe(2);
    await button(page, "Back").click();
    await expect(home(page)).toBeVisible();
  });

  test("a combine ends on Home, with the pill and the done banner", async ({
    page,
  }) => {
    const errors = await openReview(page, { utxos: [SMALL] });
    await button(page, "Combine").click();
    await expect(pill(page, "Combined 12 UTXOs into 1")).toBeVisible();
    await expect(home(page)).toBeVisible();
    await expect(page.getByText("12 UTXOs combined into 1")).toBeVisible();
    await button(page, "View TX").click();
    const { openedTabs, submitted } = await state(page);
    expect(openedTabs).toEqual([
      `https://explorer.kaspa.org/txs/${submitted[0].id}`,
    ]);
    expect((await combineRecords(page)).map(({ txid }) => txid)).toEqual([
      submitted[0].id,
    ]);

    // it is about the combine that just ran: not there at the next open
    await page.reload();
    await expect(home(page)).toBeVisible();
    await expect(page.getByText("Send fees lowered")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("Done clears the done banner", async ({ page }) => {
    await openReview(page, { utxos: [SMALL] });
    await button(page, "Combine").click();
    await expect(page.getByText("Send fees lowered")).toBeVisible();
    await button(page, "Done").click();
    await expect(page.getByText("Send fees lowered")).toHaveCount(0);
  });

  test("a failed combine ends on Home with a pill that stays until closed", async ({
    page,
  }) => {
    await openReview(page, { utxos: [SMALL], node: { rejectAt: 1 } });
    await button(page, "Combine").click();
    await expect(home(page)).toBeVisible();
    await expect(pill(page, NOT_COMBINED)).toBeVisible();
    await expect(page.getByText("Send fees lowered")).toHaveCount(0);

    await page.waitForTimeout(6_500);
    await button(page, "Close").click();
    await expect(pill(page, NOT_COMBINED)).toHaveCount(0, { timeout: 500 });

    // the next try starts without the pill of the last one
    await update(page, { node: { failsReads: true } });
    await button(page, "Combine small").click();
    await expect(pill(page, NOT_COMBINED)).toBeVisible();
    await update(page, { node: { failsReads: false } });
    await button(page, "Combine small").click();
    await expect(button(page, "Combine")).toBeEnabled();
    await expect(pill(page, NOT_COMBINED)).toHaveCount(0);
  });

  test("fewer than two small UTXOs: straight back Home, nothing to say", async ({
    page,
  }) => {
    await open(
      page,
      {
        utxos: [
          { count: 1, sompi: 0.2 * KAS },
          { count: 3, sompi: 1 * KAS },
        ],
      },
      "/utxo-combine",
    );
    await expect(home(page)).toBeVisible();
    await expect(pill(page, NOT_COMBINED)).toHaveCount(0);
  });

  test("small UTXOs worth less than their fee: Home, not combined", async ({
    page,
  }) => {
    await open(page, { utxos: [{ count: 3, sompi: 50_000 }] }, "/utxo-combine");
    await expect(home(page)).toBeVisible();
    await expect(pill(page, NOT_COMBINED)).toBeVisible();
  });

  test("Back during a combine returns to the review, Close to Home; neither opens a tab", async ({
    page,
  }) => {
    await openReview(page, { utxos: [SMALL] });
    await update(page, { holdSignAt: 1 });
    await button(page, "Combine").click();
    await expect(button(page, "Combining…")).toBeDisabled();
    // a new tab would close the popup, and the combine with it
    await button(page, "Raw Details").click();
    await button(page, "Back").click();
    await update(page, { holdSignAt: undefined });
    await expect(button(page, "Combine")).toBeEnabled();
    expect((await state(page)).openedUtxoPages).toEqual([]);

    await update(page, { holdSignAt: 2 });
    await button(page, "Combine").click();
    await expect.poll(async () => (await state(page)).signed.length).toBe(2);
    await button(page, "Close").click();
    await update(page, { holdSignAt: undefined });
    await expect(home(page)).toBeVisible();
    await expect(pill(page, NOT_COMBINED)).toHaveCount(0);
    expect((await state(page)).calls.submit).toBe(0);
  });

  test("Ledger: connect first, then the approvals it will ask for", async ({
    page,
  }) => {
    await open(
      page,
      {
        isLedger: true,
        isLedgerConnected: false,
        utxos: [{ count: 100, sompi: 0.5 * KAS }],
      },
      "/dashboard",
    );
    await button(page, "Combine small").click();
    await expect(page.getByTestId("ledger-connect")).toBeVisible();
    await button(page, "Back").click();
    await expect(home(page)).toBeVisible();

    await button(page, "Combine small").click();
    await expect(page.getByTestId("ledger-connect")).toBeVisible();
    await update(page, { isLedgerConnected: true });
    await expect(
      page.getByText("2 transactions · 2 approvals on your Ledger"),
    ).toBeVisible();
    await button(page, "Combine").click();
    await expect(pill(page, "Combined 100 UTXOs into 2")).toBeVisible();
    await button(page, "View TX").click();
    const [own] = await addresses(page);
    expect((await state(page)).openedTabs).toEqual([
      `https://explorer.kaspa.org/addresses/${own}`,
    ]);
  });
});
