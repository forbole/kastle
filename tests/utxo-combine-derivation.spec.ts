import { expect, test, type Page } from "@playwright/test";
import type { HarnessConfig } from "./utxo-combine/stubs";
import {
  addresses,
  button,
  clipboard,
  open,
  review,
  reviewAll,
  rows,
  selectAll,
  startHarness,
  state,
  stopHarness,
  update,
} from "./utxo-combine/page";

// Which key signs a combine: the real useKaspaHotWalletSigner and
// useKaspaLedgerSigner over a stub background signer and a stub Ledger, both
// holding one recovery phrase (tests/utxo-combine/stubs.tsx). The defect state
// is an account whose record is a legacy address while the wallet flag is
// unset, which has meant standard since v2.44.0.

const KAS = 100_000_000;
// SignerMismatchError's message, word for word
const MISMATCH_MESSAGE =
  "This account's signing key does not match the address its funds are held at, so Kastle cannot sign them. Nothing was signed or sent.";

const LEGACY_FLAG_UNSET = {
  accountIndex: 1,
  isLegacy: true,
  isLegacyFlag: false,
} satisfies HarnessConfig;

// The affected user's wallet, scaled down: funds split over many small UTXOs.
// The 2.63.0 report for this shape showed 11,457 entries and a first chunk of
// 80 unsigned inputs. 401 spendable ones, a coinbase payout too young to
// spend, and 30 on a second key of the same legacy account, which an unset
// flag does not watch.
const FRAGMENTED: HarnessConfig = {
  ...LEGACY_FLAG_UNSET,
  utxos: [
    { count: 392, sompi: 0.37 * KAS },
    { count: 9, sompi: 25 * KAS },
    { count: 1, sompi: 50 * KAS, daa: 9_999_990, isCoinbase: true },
    { count: 30, sompi: 0.2 * KAS, key: 1 },
  ],
};

test.beforeAll(() => startHarness("kastle-utxo-combine-derivation"));
test.afterAll(stopHarness);

/** Ticks everything and asks for the review, which does not come. */
async function refusedReview(page: Page) {
  await selectAll(page).click();
  await expect(button(page, "Review")).toBeEnabled();
  const reads = (await state(page)).calls.utxos;
  await button(page, "Review").click();
  await expect(page.getByText("UTXOs not combined")).toBeVisible();
  await button(page, "Copy logs").click();
  return { reads, report: JSON.parse(await clipboard(page)) };
}

test("legacy record at index 1, flag unset: plans, then signs with the legacy key and submits", async ({
  page,
}) => {
  const errors = await open(page, {
    ...LEGACY_FLAG_UNSET,
    utxos: [{ count: 80, sompi: 2 * KAS }],
  });
  await reviewAll(page);
  await expect(page.getByText("80 UTXOs into 1")).toBeVisible();
  await button(page, "Combine").click();
  await expect(page.getByText("Combined 80 UTXOs into 1")).toBeVisible();
  const { calls, signed, submitted } = await state(page);
  expect(signed).toEqual([
    { isLegacy: true, isSelfSweep: false, inputCount: 80 },
  ]);
  expect(calls.submit).toBe(1);
  expect(submitted[0].unsigned).toBe(0);
  expect(errors).toEqual([]);
});

test("record the phrase cannot derive: the mismatch is reported, nothing read, signed or sent", async ({
  page,
}) => {
  const errors = await open(page, {
    accountIndex: 1,
    isForeign: true,
    utxos: [{ count: 3, sompi: 2 * KAS }],
  });
  const { reads, report } = await refusedReview(page);
  expect(report).toMatchObject({
    flow: "utxo-combine-plan",
    stage: "plan:signer-check",
    signerCheck: "mismatch",
    error: `SignerMismatchError: ${MISMATCH_MESSAGE}`,
  });
  const { calls, signed } = await state(page);
  // refused before the UTXOs are read again
  expect(calls.utxos).toBe(reads);
  expect(signed).toEqual([]);
  expect(calls.submit).toBe(0);
  expect(errors).toEqual([]);
});

test.describe("fragmented legacy wallet at index 1, flag unset", () => {
  test("pre-fix selection (the raw flag): refused with SignerMismatchError before anything is signed", async ({
    page,
  }) => {
    const errors = await open(page, { ...FRAGMENTED, isPreFix: true });
    const { report } = await refusedReview(page);
    expect(report.error).toContain(MISMATCH_MESSAGE);
    const { calls, guards, plans, rounds, signed } = await state(page);
    expect(guards).toEqual(["SignerMismatchError"]);
    expect(plans).toEqual([]);
    expect(rounds).toEqual([]);
    expect(signed).toEqual([]);
    expect(calls.submit).toBe(0);
    expect(errors).toEqual([]);
  });

  test("plans 6 transactions of at most 80, signs every input with the legacy key, submits each once", async ({
    page,
  }) => {
    const errors = await open(page, FRAGMENTED);
    // the second key's 30 are not watched
    await expect(page.getByText(/^Total: 402 UTXOs · /)).toBeVisible();
    await expect(rows(page, "Maturing")).toHaveCount(1);
    await reviewAll(page);
    await expect(page.getByText("401 UTXOs into 6")).toBeVisible();
    const { guards, plans } = await state(page);
    expect(guards).toEqual(["ok"]);
    const [plan] = plans;
    const sizes = plan.parts.map(({ inputs }) => inputs.length);
    expect(sizes).toEqual([67, 67, 67, 67, 67, 66]);
    expect(plan.inputCount).toBe(401);
    expect(new Set(plan.parts.flatMap(({ inputs }) => inputs)).size).toBe(401);

    await button(page, "Combine").click();
    await expect(page.getByText("Combined 401 UTXOs into 6")).toBeVisible();
    const h = await state(page);
    expect(h.signed.map(({ isLegacy }) => isLegacy)).toEqual(
      Array(6).fill(true),
    );
    // 80 in the 2.63.0 report (first chunk), 0 now: every planned input
    // reached the node with a signature script
    expect(h.submitted.reduce((n, { unsigned }) => n + unsigned, 0)).toBe(0);

    // each submitted exactly once, with the inputs it was planned with
    expect(h.submitted.map(({ id }) => id)).toEqual(
      plan.parts.map(({ id }) => id),
    );
    for (const [i, part] of plan.parts.entries()) {
      const sent = h.submitted[i];
      expect(sent.inputs).toEqual(part.inputs);
      // its fee is what its inputs pay above its output
      const out = sent.outputs.reduce((n, { sompi }) => n + BigInt(sompi), 0n);
      expect(String(BigInt(part.sompi) - out)).toBe(part.fee);
    }

    // fee paid = the sum of the parts' fees = the plan's fee
    const fees = plan.parts.reduce((n, { fee }) => n + BigInt(fee), 0n);
    expect(String(fees)).toBe(plan.fee);
    expect(h.rounds).toEqual([
      { submitted: 6, rejected: 0, feePaid: plan.fee },
    ]);
    expect(errors).toEqual([]);
  });

  test("keyring of a different seed: refused with SignerMismatchError, nothing signed or sent", async ({
    page,
  }) => {
    const errors = await open(page, { ...FRAGMENTED, hasOtherSeed: true });
    const { report } = await refusedReview(page);
    expect(report.error).toContain(MISMATCH_MESSAGE);
    const { calls, guards, plans, signed } = await state(page);
    expect(guards).toEqual(["SignerMismatchError"]);
    expect(plans).toEqual([]);
    expect(signed).toEqual([]);
    expect(calls.submit).toBe(0);
    expect(errors).toEqual([]);
  });
});

test.describe("Ledger, legacy record at index 1, flag unset", () => {
  test("selects the legacy device account; 6 transactions read keys twice, both before the first signature", async ({
    page,
  }) => {
    const errors = await open(page, { ...FRAGMENTED, isLedger: true });
    await reviewAll(page);
    await button(page, "Combine").click();
    await expect(page.getByText("Combined 401 UTXOs into 6")).toBeVisible();
    const { ledgerLog, signed, submitted } = await state(page);
    expect(signed.map(({ isLegacy }) => isLegacy)).toEqual(Array(6).fill(true));
    expect(submitted.reduce((n, { unsigned }) => n + unsigned, 0)).toBe(0);
    expect(ledgerLog).toEqual([
      // the resolution: the flag's derivation, then the other one
      "getPublicKeys:standard",
      "getPublicKeys:legacy",
      // the ownership guard at planning, then before the first signature
      "getPublicKey:legacy",
      "getPublicKey:legacy",
      ...Array(6).fill("signTx:legacy"),
    ]);
    expect(errors).toEqual([]);
  });

  test("wrong device, then the correct one: Try again finds the legacy key without a reload", async ({
    page,
  }) => {
    const errors = await open(page, {
      ...LEGACY_FLAG_UNSET,
      isLedger: true,
      hasOtherSeed: true,
      utxos: [{ count: 80, sompi: 2 * KAS }],
    });
    const { report } = await refusedReview(page);
    expect(report.error).toContain(MISMATCH_MESSAGE);
    expect((await state(page)).ledgerLog).toEqual([
      "getPublicKeys:standard",
      "getPublicKeys:legacy",
      "getPublicKey:standard",
    ]);
    await update(page, { hasOtherSeed: false });
    await button(page, "Try again").click();
    await expect(button(page, "Combine")).toBeEnabled();
    await button(page, "Combine").click();
    await expect(page.getByText("Combined 80 UTXOs into 1")).toBeVisible();
    const { calls, guards, signed } = await state(page);
    expect(guards).toEqual(["SignerMismatchError", "ok"]);
    expect(signed.map(({ isLegacy }) => isLegacy)).toEqual([true]);
    expect(calls.submit).toBe(1);
    expect(errors).toEqual([]);
  });
});

test("the key changes after planning: Combine signs nothing and reports the mismatch", async ({
  page,
}) => {
  const errors = await open(page, { utxos: [{ count: 3, sompi: 2 * KAS }] });
  await reviewAll(page);
  await update(page, { hasOtherSeed: true });
  await button(page, "Combine").click();
  await expect(page.getByText("UTXOs not combined")).toBeVisible();
  await button(page, "Copy logs").click();
  expect(JSON.parse(await clipboard(page))).toMatchObject({
    flow: "utxo-combine-combine",
    stage: "combine:signer-check",
    signerMatchesPlan: false,
  });
  const { calls, rounds, signed } = await state(page);
  expect(rounds).toEqual([{ error: "SignerMismatchError" }]);
  expect(signed).toEqual([]);
  expect(calls.submit).toBe(0);
  expect(errors).toEqual([]);
});

test("a locked keyring: an error, and Try again plans once it is unlocked", async ({
  page,
}) => {
  const errors = await open(page, { utxos: [{ count: 3, sompi: 2 * KAS }] });
  await selectAll(page).click();
  await expect(button(page, "Review")).toBeEnabled();
  await update(page, { isLocked: true });
  await button(page, "Review").click();
  await expect(page.getByText("UTXOs not combined")).toBeVisible();
  await button(page, "Copy logs").click();
  expect(JSON.parse(await clipboard(page))).toMatchObject({
    stage: "plan:signer-check",
    signerCheck: "unavailable",
  });
  await update(page, { isLocked: false });
  await button(page, "Try again").click();
  await expect(page.getByText("3 UTXOs into 1")).toBeVisible();
  expect(errors).toEqual([]);
});

test("another account: its own list and ticks; a combine under way finishes with the first one's key", async ({
  page,
}) => {
  const errors = await open(page, {
    utxos: [
      { count: 3, sompi: 1 * KAS },
      { count: 2, sompi: 5 * KAS, account: 1 },
    ],
  });
  const [own] = await addresses(page);
  await reviewAll(page);
  await update(page, { accountIndex: 1 });
  // nothing planned for the first account is left on screen
  await expect(page.getByText("Account 1")).toBeVisible();
  await expect(page.getByText("Total: 2 UTXOs · 10.00 KAS")).toBeVisible();
  await expect(page.getByText(/selected$/)).toHaveCount(0);

  await update(page, { accountIndex: 0 });
  await expect(page.getByText("Total: 3 UTXOs · 3.00 KAS")).toBeVisible();
  await selectAll(page).click();
  await review(page);
  await update(page, { holdSignAt: 1 });
  await button(page, "Combine").click();
  await expect.poll(async () => (await state(page)).signed.length).toBe(1);
  await update(page, { accountIndex: 1 });
  await update(page, { holdSignAt: undefined });
  await expect(page.getByText("Combined 3 UTXOs into 1")).toBeVisible();
  const { submitted } = await state(page);
  expect(submitted).toHaveLength(1);
  expect(submitted[0].unsigned).toBe(0);
  const { address } = await page.evaluate(
    () =>
      (
        JSON.parse(
          localStorage.getItem("local:utxo_combine_history") ?? "[]",
        ) as { address: string }[]
      )[0],
  );
  expect(address).toBe(own);
  expect(errors).toEqual([]);
});

// Each signing path of the real useKaspaHotWalletSigner, called on the legacy
// record with the flag unset: the background must get the legacy derivation.
test.describe("hot wallet signing paths, legacy record at index 1, flag unset", () => {
  for (const method of [
    "signInputDigest",
    "signBraidDeposit",
    "signMessage",
  ] as const) {
    test(`${method} sends isLegacy true`, async ({ page }) => {
      const errors = await open(page, LEGACY_FLAG_UNSET);
      await page.waitForFunction(() => window.__utxo?.hotSigner());
      await page.evaluate(async (method) => {
        const signer = window.__utxo.hotSigner()!;
        if (method === "signInputDigest") {
          await signer.signInputDigest(
            { serializeToSafeJSON: () => "{}" } as never,
            0,
          );
        } else if (method === "signBraidDeposit") {
          await signer.signBraidDeposit({
            ref: "probe",
            network: "mainnet",
            userPublicKey: "",
            signInputs: [],
            sighashes: [],
            walletJson: "",
          } as never);
        } else {
          await signer.signMessage("probe");
        }
      }, method);
      expect((await state(page)).isLegacyBy[method]).toEqual([true]);
      expect(errors).toEqual([]);
    });
  }
});

test("failure report: isLegacy is the derivation used, isLegacyWalletEnabled the flag", async ({
  page,
}) => {
  const errors = await open(page, {
    ...LEGACY_FLAG_UNSET,
    utxos: [{ count: 80, sompi: 2 * KAS }],
    node: { rejectAt: 1 },
  });
  await reviewAll(page);
  await button(page, "Combine").click();
  await expect(page.getByText("UTXOs not combined")).toBeVisible();
  await button(page, "Copy logs").click();
  expect(JSON.parse(await clipboard(page))).toMatchObject({
    rejected: 1,
    lastError: expect.stringContaining("rejected by the stub node"),
    signerMatchesPlan: true,
    isLegacy: true,
    isLegacyWalletEnabled: false,
  });
  expect((await state(page)).signed.map(({ isLegacy }) => isLegacy)).toEqual([
    true,
  ]);
  expect(errors).toEqual([]);
});
