import { expect, test, type Page } from "@playwright/test";
import type { HarnessConfig } from "./utxo-combine/stubs";
import {
  addresses,
  button,
  clipboard,
  combineRecords,
  inFlight,
  open,
  review,
  reviewAll,
  rows,
  selectAll,
  startHarness,
  state,
  stopHarness,
  stored,
  summary,
  update,
} from "./utxo-combine/page";

// The real UTXO screens, hooks, engine and WASM, built by
// tests/utxo-combine/vite.config.mjs, over a stub wallet and a stub node that
// keeps the UTXO set.

const KAS = 100_000_000;
// what the network asks for one transaction with 2 inputs and 1 output
const FEE_OF_TWO = "0.002742 KAS";

// the list shows local dates
test.use({ timezoneId: "UTC" });

test.beforeAll(() => startHarness("kastle-utxo-combine"));
test.afterAll(stopHarness);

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

  test("a node without a DAA score: the list shows, and the warning names no address", async ({
    page,
  }) => {
    const warnings: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "warning") warnings.push(message.text());
    });
    await open(page, {
      utxos: [{ count: 3, sompi: 2 * KAS }],
      node: { failsDaa: true },
    });
    await expect(rows(page, "2.00 KAS")).toHaveCount(3);
    expect(warnings).toEqual([
      "getBlockDagInfo failed; UTXO maturity unchecked Error: stub node: no DAG info for [ADDRESS]",
    ]);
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

  test("Shift ticks and unticks the range from the row clicked last, in the order shown", async ({
    page,
  }) => {
    await open(page, {
      utxos: [1, 2, 3, 4, 5, 6].map((kas) => ({ count: 1, sompi: kas * KAS })),
    });
    await button(page, "Sort").click();
    await page.getByText("Smallest", { exact: true }).click();
    const row = (kas: number) => rows(page, `${kas}.00 KAS`);
    const ticked = async () => {
      const states = await Promise.all(
        [1, 2, 3, 4, 5, 6].map((kas) => row(kas).getAttribute("aria-checked")),
      );
      return states.flatMap((value, i) => (value === "true" ? [i + 1] : []));
    };
    await row(2).click();
    await row(5).click({ modifiers: ["Shift"] });
    expect(await ticked()).toEqual([2, 3, 4, 5]);
    await expect(page.getByText("14.00 KAS · ≈ $7.00")).toBeVisible();

    // from a row that has not changed since: it unticks what is ticked by now
    await row(4).click();
    expect(await ticked()).toEqual([2, 3, 5]);
    await row(3).click({ modifiers: ["Shift"] });
    expect(await ticked()).toEqual([2, 5]);

    // and after another order, the range is the one on screen
    await button(page, "Sort").click();
    await page.getByText("Largest", { exact: true }).click();
    await row(6).click();
    await row(4).click({ modifiers: ["Shift"] });
    expect(await ticked()).toEqual([2, 4, 5, 6]);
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

  test("inputs that cannot be stored as in use stop the combine after the one that was sent", async ({
    page,
  }) => {
    await open(page, { utxos: [{ count: 200, sompi: 1 * KAS }] });
    await reviewAll(page);
    await update(page, { isSessionFull: true });
    await button(page, "Combine").click();
    await expect(page.getByText("UTXOs not combined")).toBeVisible();
    const { calls, signed, submitted } = await state(page);
    expect([signed.length, calls.submit]).toEqual([1, 1]);
    // it was sent: counted, and named in the history
    expect((await combineRecords(page)).map(({ txid }) => txid)).toEqual([
      submitted[0].id,
    ]);
    await button(page, "Copy logs").click();
    expect(JSON.parse(await clipboard(page))).toMatchObject({
      flow: "utxo-combine-combine",
      stopReason: "quarantine-failed",
      total: 3,
      submitted: 1,
      rejected: 0,
      unconfirmed: 0,
      lastError:
        "QuarantineError: Could not store the UTXOs in use: Error: Session storage quota bytes exceeded.",
    });
  });

  test("every transaction accepted, the last one's inputs not stored as in use: combined", async ({
    page,
  }) => {
    const warnings: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "warning") warnings.push(message.text());
    });
    await open(page, { utxos: [{ count: 200, sompi: 1 * KAS }] });
    await reviewAll(page);
    await update(page, { holdSignAt: 3 });
    await button(page, "Combine").click();
    // the first two are stored; the third is at the signer
    await expect(button(page, "Combining (3/3)…")).toBeDisabled();
    await update(page, { isSessionFull: true, holdSignAt: undefined });
    await expect(page.getByText("Combined 200 UTXOs into 3")).toBeVisible();

    const { calls, submitted } = await state(page);
    expect(calls.submit).toBe(3);
    expect((await combineRecords(page)).map(({ txid }) => txid)).toEqual(
      submitted.map(({ id }) => id),
    );
    expect((await inFlight(page)).map(({ key }) => key).sort()).toEqual(
      submitted
        .slice(0, 2)
        .flatMap(({ inputs }) => inputs)
        .sort(),
    );
    expect(warnings).toContain(
      "QuarantineError: Could not store the UTXOs in use: Error: Session storage quota bytes exceeded.",
    );
  });

  test("the only transaction left unanswered and not stored as in use: not combined", async ({
    page,
  }) => {
    await page.clock.install();
    await open(page, {
      utxos: [{ count: 2, sompi: 1 * KAS }],
      node: { hangFrom: 1 },
    });
    await reviewAll(page);
    await update(page, { isSessionFull: true });
    await button(page, "Combine").click();
    await expect.poll(async () => (await state(page)).calls.submit).toBe(1);
    await page.clock.fastForward(21_000);
    await expect(page.getByText("UTXOs not combined")).toBeVisible();
    await button(page, "Copy logs").click();
    expect(JSON.parse(await clipboard(page))).toMatchObject({
      stopReason: "first-failure",
      total: 1,
      submitted: 0,
      unconfirmed: 1,
      lastError:
        "QuarantineError: Could not store the UTXOs in use: Error: Session storage quota bytes exceeded.",
    });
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

  test("Close works while a silent node holds the planning; the ticks do not change", async ({
    page,
  }) => {
    await open(page, {
      utxos: [{ count: 3, sompi: 2 * KAS }],
      node: { hangReadsFrom: 2 },
    });
    await rows(page, "2.00 KAS").nth(0).click();
    await rows(page, "2.00 KAS").nth(1).click();
    await expect(button(page, "Review")).toBeEnabled();
    await button(page, "Review").click();
    await expect(page.getByText("Estimating fee…")).toBeVisible();

    // Playwright will not click what takes no clicks unless told to
    await rows(page, "2.00 KAS").nth(2).click({ force: true });
    await expect(page.getByText("2 UTXOs selected")).toBeVisible();
    await button(page, "Close").click();
    expect((await state(page)).closed).toBe(1);
  });

  test("a silent node at Review: an error after 20 s for each of the two reads", async ({
    page,
  }) => {
    await page.clock.install();
    await open(page, {
      utxos: [{ count: 3, sompi: 2 * KAS }],
      node: { hangReadsFrom: 2 },
    });
    await selectAll(page).click();
    await expect(button(page, "Review")).toBeEnabled();
    await button(page, "Review").click();
    const reads = async () => (await state(page)).calls.utxos;
    await expect.poll(reads).toBe(2);
    await page.clock.fastForward(20_000);
    await expect.poll(reads).toBe(3);
    await expect(page.getByText("Estimating fee…")).toBeVisible();
    await page.clock.fastForward(20_000);
    await expect(page.getByText("UTXOs not combined")).toBeVisible();
    await button(page, "Copy logs").click();
    expect(JSON.parse(await clipboard(page))).toMatchObject({
      flow: "utxo-combine-plan",
      stage: "plan:utxo-query",
      code: "utxo-query-failed",
      utxoQuery: "threw",
      utxoFallback: "threw",
      cause: "Error: The node did not list the UTXOs within 20 s",
    });

    await update(page, { node: { hangReadsFrom: undefined } });
    await button(page, "Try again").click();
    await expect(page.getByText("3 UTXOs into 1")).toBeVisible();
  });

  test("the read at Review fails once: the second one plans", async ({
    page,
  }) => {
    await open(page, { utxos: [{ count: 3, sompi: 1 * KAS }] });
    await selectAll(page).click();
    await expect(button(page, "Review")).toBeEnabled();
    const before = (await state(page)).calls.utxos;
    await update(page, { node: { failNextReads: 1 } });
    await button(page, "Review").click();
    await expect(page.getByText("3 UTXOs into 1")).toBeVisible();
    expect((await state(page)).calls.utxos).toBe(before + 2);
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

  test("?select=small&raw=1 opens the review also when the account loads after the page", async ({
    page,
  }) => {
    const errors = await open(
      page,
      { isWalletLoading: true, utxos: [{ count: 3, sompi: 0.4 * KAS }] },
      "/utxo?select=small&raw=1",
    );
    await expect(page.getByText("Opening the gates...")).toBeVisible();
    await update(page, { isWalletLoading: false });
    await expect(page.getByText("3 UTXOs into 1")).toBeVisible();
    await expect(page.getByText("Inputs (3)")).toBeVisible();

    // from here on another account is a switch: its list, nothing ticked
    await update(page, { accountIndex: 1 });
    await expect(page.getByText("No UTXOs yet")).toBeVisible();
    expect(errors).toEqual([]);
  });

  const DUST = { count: 3, sompi: 50_000 };
  const LARGE = { count: 3, sompi: 2 * KAS };
  const TOO_FEW = "Select at least 2 UTXOs";
  const TOO_HIGH = "Fee is higher than the amount";
  const reasons: [string, HarnessConfig, string, string][] = [
    [
      "small ones worth less than their fee",
      { utxos: [DUST, LARGE] },
      "3 UTXOs selected",
      TOO_HIGH,
    ],
    [
      // the ticks are the planned ones, not those of the page's first read
      "the same, most of them listed only by the second read",
      { utxos: [DUST], node: { firstReadLists: 1 } },
      "3 UTXOs selected",
      TOO_HIGH,
    ],
    [
      "one small UTXO",
      { utxos: [{ count: 1, sompi: 0.4 * KAS }, LARGE] },
      "1 UTXO selected",
      TOO_FEW,
    ],
    ["no small UTXO", { utxos: [LARGE] }, "0 UTXOs selected", TOO_FEW],
    [
      "a single UTXO",
      { utxos: [{ count: 1, sompi: 0.4 * KAS }] },
      "0 UTXOs selected",
      "Nothing to combine",
    ],
    [
      "one available, the others pending",
      {
        utxos: [
          { count: 1, sompi: 0.4 * KAS },
          { count: 3, sompi: 0.4 * KAS, daa: 9_999_995 },
        ],
      },
      "0 UTXOs selected",
      "Nothing to combine",
    ],
  ];
  for (const [name, config, selected, reason] of reasons) {
    test(`?select=small without a combine says why, nothing clicked: ${name}`, async ({
      page,
    }) => {
      const errors = await open(page, config, "/utxo?select=small");
      await expect(page.getByText(reason, { exact: true })).toBeVisible();
      await expect(page.getByText(selected, { exact: true })).toBeVisible();
      await expect(button(page, "Review")).toBeDisabled();
      expect(errors).toEqual([]);
    });
  }

  test("?select=small of an empty wallet: no UTXOs yet, and no footer", async ({
    page,
  }) => {
    await open(page, { utxos: [] }, "/utxo?select=small");
    await expect(page.getByText("No UTXOs yet")).toBeVisible();
    await expect(button(page, "Review")).toHaveCount(0);
  });

  test("after the reason the list works as ever; opened by itself it has no footer", async ({
    page,
  }) => {
    await open(page, { utxos: [LARGE] }, "/utxo?select=small");
    await expect(page.getByText(TOO_FEW)).toBeVisible();
    await reviewAll(page);
    await expect(page.getByText("3 UTXOs into 1")).toBeVisible();

    const list = await page.context().newPage();
    await open(list, { utxos: [LARGE] });
    await expect(rows(list, "2.00 KAS")).toHaveCount(3);
    await expect(button(list, "Review")).toHaveCount(0);
  });

  test("Back and Try again keep what the review showed, UTXOs that arrived before it included", async ({
    page,
  }) => {
    await open(
      page,
      {
        utxos: [{ count: 4, sompi: 0.4 * KAS }],
        node: { firstReadLists: 2, rejectAt: 1 },
      },
      "/utxo?select=small",
    );
    await expect(page.getByText("4 UTXOs into 1")).toBeVisible();
    await button(page, "Combine").click();
    await expect(page.getByText("UTXOs not combined")).toBeVisible();
    await button(page, "Try again").click();
    await expect(page.getByText("4 UTXOs into 1")).toBeVisible();
    await button(page, "Back").click();
    await expect(page.getByText("4 UTXOs selected")).toBeVisible();
  });
});

test.describe("UTXOs in use", () => {
  /** A combine of 100 whose first transaction, 50 inputs, got no answer. */
  async function leaveHalfInUse(page: Page) {
    await page.clock.install();
    await open(page, {
      utxos: [{ count: 100, sompi: 1 * KAS }],
      node: { hangFrom: 1 },
    });
    await reviewAll(page);
    await button(page, "Combine").click();
    await expect.poll(async () => (await state(page)).calls.submit).toBe(1);
    await page.clock.fastForward(21_000);
    await button(page, "Try again").click();
    await expect(page.getByText("50 UTXOs into 1")).toBeVisible();
  }
  const inUse = (page: Page) => rows(page, "In use");
  const reads = async (page: Page) => (await state(page)).calls.utxos;

  test("on the open list they are free again after 10 minutes, with no balance change", async ({
    page,
  }) => {
    await leaveHalfInUse(page);
    await button(page, "Back").click();
    await expect(inUse(page)).toHaveCount(50);
    const before = await reads(page);
    await page.clock.fastForward(500_000);
    await expect(inUse(page)).toHaveCount(50);
    expect(await reads(page)).toBe(before);

    // the read at that moment fails: another one follows
    await update(page, { node: { failsReads: true } });
    await page.clock.fastForward(100_000);
    await expect.poll(() => reads(page)).toBe(before + 1);
    await expect(inUse(page)).toHaveCount(50);
    await update(page, { node: { failsReads: false } });
    await page.clock.fastForward(10_000);
    await expect(inUse(page)).toHaveCount(0);
    expect(await reads(page)).toBe(before + 2);

    // and then there is nothing to wait for
    await page.clock.fastForward(1_200_000);
    expect(await reads(page)).toBe(before + 2);
    await selectAll(page).click();
    await expect(page.getByText("100 UTXOs selected")).toBeVisible();
  });

  test("a review reads nothing when their time is up; the list does after it", async ({
    page,
  }) => {
    await leaveHalfInUse(page);
    const before = await reads(page);
    await page.clock.fastForward(700_000);
    await expect(page.getByText("50 UTXOs into 1")).toBeVisible();
    expect(await reads(page)).toBe(before);
    await button(page, "Back").click();
    await expect(inUse(page)).toHaveCount(0);
    expect(await reads(page)).toBe(before + 1);
  });
});

test.describe("fresh reads that overlap", () => {
  const cached = (page: Page, count: number) =>
    page.getByText(`${count} UTXOs in the cache`);
  const readFresh = (page: Page) =>
    page.evaluate(() => window.__utxo.readFresh!());
  const spendOne = (page: Page) =>
    page.evaluate(() =>
      window.__utxo.update({ utxos: window.__utxo.state().utxos.slice(1) }),
    );

  test("the older one answers last: its caller gets it, the cache keeps the newer", async ({
    page,
  }) => {
    await open(
      page,
      { utxos: [{ count: 3, sompi: 1 * KAS }], node: { holdReadAt: 1 } },
      "/reads",
    );
    const older = readFresh(page);
    await expect.poll(async () => (await state(page)).calls.utxos).toBe(1);
    await spendOne(page);
    expect(await readFresh(page)).toBe(2);
    await expect(cached(page, 2)).toBeVisible();
    await update(page, { node: { holdReadAt: undefined } });
    expect(await older).toBe(3);
    await expect(cached(page, 2)).toBeVisible();

    // the next one is newer than both
    await spendOne(page);
    expect(await readFresh(page)).toBe(1);
    await expect(cached(page, 1)).toBeVisible();
  });

  test("the newer one fails: the older answer still counts", async ({
    page,
  }) => {
    await open(
      page,
      { utxos: [{ count: 3, sompi: 1 * KAS }], node: { holdReadAt: 1 } },
      "/reads",
    );
    const older = readFresh(page);
    await expect.poll(async () => (await state(page)).calls.utxos).toBe(1);
    await update(page, { node: { failsReads: true } });
    await expect(readFresh(page)).rejects.toThrow("could not read");
    await update(page, { node: { failsReads: false, holdReadAt: undefined } });
    expect(await older).toBe(3);
    await expect(cached(page, 3)).toBeVisible();
  });
});

test("a read that answers late keeps the inputs sent while it waited, and settles the older ones", async ({
  page,
}) => {
  await open(
    page,
    { utxos: [{ count: 3, sompi: 1 * KAS }], node: { holdReadAt: 1 } },
    "/reads",
  );
  /** Stores an input the held answer does not have. */
  const send = (key: string) =>
    page.evaluate((k) => {
      const name = "session:utxo-in-flight";
      const entry = {
        key: k,
        networkId: "mainnet",
        address: window.__utxo.addresses[0],
        at: Date.now(),
        state: "submitted",
      };
      const all = JSON.parse(localStorage.getItem(name) ?? "[]");
      localStorage.setItem(name, JSON.stringify([...all, entry]));
    }, key);
  await send("before:0");
  await page.waitForTimeout(5);
  const late = page.evaluate(() => window.__utxo.readFresh!());
  await expect.poll(async () => (await state(page)).calls.utxos).toBe(1);
  await page.waitForTimeout(5);
  await send("after:0");
  await update(page, { node: { holdReadAt: undefined } });
  expect(await late).toBe(3);
  expect((await inFlight(page)).map(({ key }) => key)).toEqual(["after:0"]);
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
  /**
   * Home shows an overview a moment before it stores it. What is done to the
   * storage, or a reload, has to wait for that write: it would land after a
   * clear and bring the cleared overview back, or be lost.
   */
  const overviewStored = async (page: Page, smallCount: number) => {
    const [own] = await addresses(page);
    await expect
      .poll(() => stored(page, `local:cache:utxoOverview:mainnet:${own}`))
      .toMatchObject({ smallCount });
  };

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

  test("the sheet's Combine now: the review here, or the full tab that says why there is none", async ({
    page,
  }) => {
    const combineNow = async (on: Page) => {
      // Home knows the UTXOs
      await expect(on.getByText(/^\d+ UTXOs · /)).toBeVisible();
      await button(on, "Learn more").click();
      await button(on, "Combine now").click();
    };
    await open(page, { utxos: [SMALL] }, "/dashboard");
    await combineNow(page);
    await expect(page.getByText("12 small UTXOs into 1")).toBeVisible();
    expect((await state(page)).openedUtxoPages).toEqual([]);

    const dust = { utxos: [{ count: 3, sompi: 50_000 }] };
    const other = await page.context().newPage();
    await open(other, dust, "/dashboard");
    await combineNow(other);
    const [options] = (await state(other)).openedUtxoPages;
    const tab = await page.context().newPage();
    // what openUtxoPage makes of its options
    const query = new URLSearchParams(options as Record<string, string>);
    await open(tab, dust, `/utxo?${query}`);
    await expect(tab.getByText("Fee is higher than the amount")).toBeVisible();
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
    await overviewStored(page, 100);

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

  test("Home reads the node again when what it knows is 10 minutes old", async ({
    page,
  }) => {
    await page.clock.install();
    await open(
      page,
      { utxos: [{ count: 100, sompi: 0.5 * KAS }] },
      "/dashboard",
    );
    const offer = page.getByText("Combine 100 small UTXOs");
    const count = page.getByText("100 UTXOs · 50.00 KAS");
    const reads = async () => (await state(page)).calls.utxos;
    await expect(offer).toBeVisible();
    await overviewStored(page, 100);

    // a combine of all of them got no answer: nothing left to offer
    await page.evaluate(() => {
      localStorage.clear();
      const entries = window.__utxo.state().utxos.map((utxo) => ({
        key: `${utxo.outpoint.transactionId}:${utxo.outpoint.index}`,
        networkId: "mainnet",
        address: String(utxo.address),
        at: Date.now(),
        state: "unconfirmed",
      }));
      localStorage.setItem("session:utxo-in-flight", JSON.stringify(entries));
    });
    await page.reload();
    await expect(count).toBeVisible();
    await expect(offer).toHaveCount(0);
    expect(await reads()).toBe(1);
    await overviewStored(page, 0);

    // the popup opened again 5 minutes later: from storage, for what is left
    await page.clock.fastForward(300_000);
    await page.reload();
    await expect(count).toBeVisible();
    await page.clock.fastForward(270_000);
    await expect(offer).toHaveCount(0);
    expect(await reads()).toBe(0);
    await page.clock.fastForward(30_000);
    await expect(offer).toBeVisible();
    expect(await reads()).toBe(1);

    // and again 10 minutes after what it read itself
    await page.clock.fastForward(570_000);
    expect(await reads()).toBe(1);
    await page.clock.fastForward(30_000);
    await expect.poll(reads).toBe(2);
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

  test("another account picked during a combine: cancelled, the review is that account's", async ({
    page,
  }) => {
    const errors = await openReview(page, {
      utxos: [SMALL, { count: 5, sompi: 0.3 * KAS, account: 1 }],
    });
    await update(page, { holdSignAt: 1 });
    await button(page, "Combine").click();
    await expect.poll(async () => (await state(page)).signed.length).toBe(1);
    await update(page, { accountIndex: 1 });
    // the running combine is still the first account's
    await expect(page.getByText("12 small UTXOs into 1")).toBeVisible();
    await button(page, "Back").click();
    await update(page, { holdSignAt: undefined });

    await expect(page.getByText("5 small UTXOs into 1")).toBeVisible();
    await expect(summary(page, "Amount")).toContainText("1.50 KAS");
    const other = await page.evaluate(
      () => window.__utxo.state().utxos.at(-1)!.address,
    );
    await expect(page.getByText(String(other), { exact: true })).toBeVisible();
    expect((await state(page)).calls.submit).toBe(0);

    // and what it combines is that account's
    await button(page, "Combine").click();
    await expect(pill(page, "Combined 5 UTXOs into 1")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("without a node: Back and Close lead Home, and the review comes with the node", async ({
    page,
  }) => {
    const errors = await open(
      page,
      { utxos: [SMALL], isAppConnected: false },
      "/dashboard",
    );
    for (const leave of ["Back", "Close"]) {
      await button(page, "Combine small").click();
      await expect(
        page.getByRole("heading", { name: "Combine UTXOs" }),
      ).toBeVisible();
      await expect(button(page, leave)).toBeInViewport();
      await button(page, leave).click();
      await expect(home(page)).toBeVisible();
    }
    // nothing failed: there is nothing to tell
    await expect(pill(page, NOT_COMBINED)).toHaveCount(0);

    await button(page, "Combine small").click();
    await expect(button(page, "Back")).toBeVisible();
    await update(page, { isAppConnected: true });
    await expect(page.getByText("12 small UTXOs into 1")).toBeVisible();
    expect(errors).toEqual([]);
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
