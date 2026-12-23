import { expect, test, type Page } from "@playwright/test";
import { build } from "vite";
import http from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// The real OptimizeFunds page, built by tests/optimize-funds/vite.config.mjs:
// real lib/consolidate and WASM, stub wallet / RPC / signer / UTXO hooks.
// Query: account=A|B, signer=A|B|none, index, legacy=1, ledger=1. Account A
// holds 200 entries (3 transactions), B 250 (4 transactions). utxo=no-data:
// SWR's revalidation gives no answer; node=ok|empty|none|fail: what the
// node's direct getUtxosByAddresses (the fallback) answers; spent=all|N.
// hang=N: the node never answers a submit after the first N; reject=N: it
// rejects submit N.

const ALREADY_FIT = "already fit in a single transaction";
const MISMATCH = "signing key does not match";

let base: string;
let server: http.Server;

// Builds the harness in `mode` and serves it; resolves to the base URL.
async function serveHarness(mode: string | undefined, name: string) {
  const outDir = path.join(tmpdir(), `${name}-${process.pid}`);
  // vite.build sets NODE_ENV=production in this worker; keep it for React.
  const env = process.env.NODE_ENV;
  await build({
    configFile: path.resolve("tests/optimize-funds/vite.config.mjs"),
    mode,
    build: { outDir },
  });
  if (env === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = env;
  const httpServer = http.createServer((req, res) => {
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
        }[path.extname(file)] ?? "text/html",
    });
    res.end(readFileSync(file));
  });
  await new Promise<void>((r) => httpServer.listen(0, "127.0.0.1", r));
  return {
    server: httpServer,
    base: `http://127.0.0.1:${(httpServer.address() as { port: number }).port}`,
  };
}

test.beforeAll(async () => {
  ({ server, base } = await serveHarness(undefined, "kastle-optimize-funds"));
});
test.afterAll(() => server?.close());

async function open(page: Page, query: string) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${base}/?${query}`);
  return errors;
}

const calls = (page: Page) =>
  page.evaluate(() => window.__optimize.state().calls);
const failed = (page: Page) =>
  page.evaluate(() => window.__optimize.state().failed);
const optimizeBtn = (page: Page) =>
  page.getByRole("button", { name: "Optimize", exact: true });

test("signer owns the account: the confirm panel is shown", async ({
  page,
}) => {
  const errors = await open(page, "account=A&signer=A");
  await expect(optimizeBtn(page)).toBeEnabled();
  await expect(page.getByText("Entries before")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect((await calls(page)).getAddress).toBe(1);
  expect(errors).toEqual([]);
});

test("signer owns the account: Optimize signs and submits every planned transaction", async ({
  page,
}) => {
  const errors = await open(page, "account=A&signer=A");
  const txRow = page
    .locator("span", { hasText: /^Transactions$/ })
    .locator("..");
  // A's 200 entries plan 3 transactions
  await expect(txRow).toContainText("3");
  await optimizeBtn(page).click();
  await expect(page.getByText("Optimize succeeded stub")).toBeVisible();
  const c = await calls(page);
  // once while planning, once by runConsolidation on the signing object
  expect(c.getAddress).toBe(2);
  expect(c.signTx).toBe(3);
  expect(c.submit).toBe(3);
  expect(await page.evaluate(() => window.__optimize.state().succeeded)).toBe(
    true,
  );
  expect(await failed(page)).toBeUndefined();
  expect(errors).toEqual([]);
});

test("signer key differs from the account: error shown, never 'already fit'", async ({
  page,
}) => {
  const errors = await open(page, "account=A&signer=B");
  const alert = page.getByRole("alert");
  await expect(alert).toContainText(MISMATCH);
  await expect(alert).toContainText("Nothing was signed or sent");
  await expect(alert).toHaveClass(/text-red-500/);
  await expect(alert).not.toContainText("kaspa:");
  await expect(page.getByText(ALREADY_FIT)).toHaveCount(0);
  await expect(optimizeBtn(page)).toHaveCount(0);
  const c = await calls(page);
  // refused before the entries were even planned
  expect(c.revalidate).toBe(0);
  expect(c.signTx).toBe(0);
  expect(c.submit).toBe(0);
  expect(errors).toEqual([]);
});

test("getAddress failure: error shown, never 'already fit'", async ({
  page,
}) => {
  const errors = await open(page, "account=A&signer=fail");
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("Could not read the signing key's address");
  await expect(alert).toHaveClass(/text-red-500/);
  await expect(page.getByText(ALREADY_FIT)).toHaveCount(0);
  await expect(optimizeBtn(page)).toHaveCount(0);
  const c = await calls(page);
  expect(c.revalidate).toBe(0);
  expect(c.signTx).toBe(0);
  expect(errors).toEqual([]);
});

test("getAddress failure: Retry plans again once the signer recovers", async ({
  page,
}) => {
  const errors = await open(page, "account=A&signer=fail");
  await expect(page.getByRole("alert")).toContainText(
    "Could not read the signing key's address",
  );
  await expect(optimizeBtn(page)).toHaveCount(0);
  // the harness keeps one signer object: nothing but Retry can re-plan
  await page.evaluate(() => window.__optimize.update({ signerFails: false }));
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(optimizeBtn(page)).toBeEnabled();
  await expect(page.getByText("Entries before")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("legacy toggle after planning: Optimize signs nothing and reports the mismatch", async ({
  page,
}) => {
  const errors = await open(page, "account=A&signer=A&index=1");
  await expect(optimizeBtn(page)).toBeEnabled();
  // the toggle changes the signer's key, not the account address
  await page.evaluate(() => {
    const { addresses, update } = window.__optimize;
    update({ signerAddress: addresses.B, isLegacy: true });
  });
  await optimizeBtn(page).click();
  await expect(page.getByText("Optimize failed stub")).toBeVisible();
  const c = await calls(page);
  expect(c.signTx).toBe(0);
  expect(c.submit).toBe(0);
  const f = await failed(page);
  expect(f?.errorName).toBe("SignerMismatchError");
  expect(f?.report?.signerMatchesPlan).toBe(false);
  expect(f?.report?.accountIndex).toBe(1);
  expect(f?.report?.isLegacy).toBe(true);
  expect(f?.report?.walletType).toBe("hot");
  expect(JSON.stringify(f?.report)).not.toContain("kaspa:");
  expect(errors).toEqual([]);
});

test("account switch to an address the signer does not own: re-plans, refuses, signs nothing", async ({
  page,
}) => {
  const errors = await open(page, "account=A&signer=A");
  await expect(optimizeBtn(page)).toBeEnabled();
  await page.evaluate(() => {
    const { addresses, update } = window.__optimize;
    update({ accountAddress: addresses.B });
  });
  await expect(page.getByRole("alert")).toContainText(MISMATCH);
  await expect(optimizeBtn(page)).toHaveCount(0);
  await expect(page.getByText(ALREADY_FIT)).toHaveCount(0);
  const c = await calls(page);
  expect(c.getAddress).toBe(2);
  expect(c.signTx).toBe(0);
  expect(c.submit).toBe(0);
  expect(errors).toEqual([]);
});

test("account switch with the signer following: the page re-plans for the new address", async ({
  page,
}) => {
  const errors = await open(page, "account=A&signer=A");
  await expect(page.getByText("Transactions")).toBeVisible();
  const txRow = page
    .locator("span", { hasText: /^Transactions$/ })
    .locator("..");
  await expect(txRow).toContainText("3");
  await page.evaluate(() => {
    const { addresses, update } = window.__optimize;
    update({ accountAddress: addresses.B, signerAddress: addresses.B });
  });
  // B's 250 entries plan 4 transactions: the plan is no longer A's
  await expect(txRow).toContainText("4");
  expect((await calls(page)).revalidate).toBe(2);
  expect(errors).toEqual([]);
});

test("Ledger not connected: plans without the early check, shows the connect step", async ({
  page,
}) => {
  const errors = await open(page, "account=A&signer=none&ledger=1");
  await expect(page.getByTestId("ledger-connect")).toBeVisible();
  await expect.poll(async () => (await calls(page)).revalidate).toBe(1);
  // connecting a device whose key is not A's: the round is refused before signing
  await page.evaluate(() => {
    const { addresses, update } = window.__optimize;
    update({ signerAddress: addresses.B });
  });
  await optimizeBtn(page).click();
  await expect(page.getByText("Optimize failed stub")).toBeVisible();
  const c = await calls(page);
  expect(c.signTx).toBe(0);
  expect(c.submit).toBe(0);
  expect((await failed(page))?.report?.walletType).toBe("ledger");
  expect(errors).toEqual([]);
});

// "Copy logs" on the plan-error banner: the report built from the thrown
// value, naming what the planning run saw.
const NO_ENTRIES = "No UTXOs to consolidate";
// UTXO_QUERY_FAILED_MESSAGE, word for word
const QUERY_FAILED =
  "Kastle could not read this wallet's UTXOs from the node, so nothing was planned and your funds were not touched. Retry in a moment.";

async function stubClipboard(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: (text: string) => {
          (window as unknown as { __clip: string }).__clip = text;
          return Promise.resolve();
        },
      },
    });
  });
}

async function copyLogs(page: Page) {
  await page.getByRole("button", { name: "Copy logs" }).click();
  const text = await page.evaluate(
    () => (window as unknown as { __clip?: string }).__clip,
  );
  expect(text).toBeTruthy();
  expect(text).not.toContain("kaspa:");
  return JSON.parse(text!) as Record<string, unknown>;
}

test("no-entries, node lists nothing: Copy logs names the address and counts", async ({
  page,
}) => {
  await stubClipboard(page);
  const errors = await open(page, "account=A&signer=A&index=3&entries=0");
  await expect(page.getByRole("alert")).toHaveText(`Error: ${NO_ENTRIES}`);
  const report = await copyLogs(page);
  const a = await page.evaluate(() => window.__optimize.addresses.A);
  expect(report).toMatchObject({
    flow: "optimize-funds-plan",
    error: `Error: ${NO_ENTRIES}`,
    code: "no-entries",
    walletType: "hot",
    networkId: "mainnet",
    accountIndex: 3,
    addressPrefix: "kaspa",
    addressTail: a.slice(-6),
    utxoQuery: "ok",
    fetchedCount: 0,
    spentOutpointsCount: 0,
    liveCount: 0,
    planThreshold: 80,
  });
  // the node answered: an empty wallet is not a failed read
  expect(report).not.toHaveProperty("utxoFallback");
  await expect(page.getByText(QUERY_FAILED)).toHaveCount(0);
  expect((await calls(page)).nodeUtxo).toBe(0);
  expect(errors).toEqual([]);
});

test("UTXO read with no answer, direct read fails: query-failed, never no-entries, Retry offered", async ({
  page,
}) => {
  await stubClipboard(page);
  const errors = await open(page, "account=A&signer=A&utxo=no-data&node=fail");
  const alert = page.getByRole("alert");
  await expect(alert).toHaveText(`Error: ${QUERY_FAILED}`);
  await expect(alert).toContainText("could not read this wallet's UTXOs");
  await expect(page.getByText(NO_ENTRIES)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  const report = await copyLogs(page);
  expect(report).toMatchObject({
    flow: "optimize-funds-plan",
    stage: "plan:utxo-query",
    code: "utxo-query-failed",
    signerCheck: "ok",
    utxoQuery: "no-data",
    utxoFallback: "threw",
  });
  expect(report.cause).toContain("stub node: request timed out");
  for (const field of ["fetchedCount", "liveCount"]) {
    expect(report).not.toHaveProperty(field);
  }
  // one direct read, no retry storm
  expect(await calls(page)).toMatchObject({ revalidate: 1, nodeUtxo: 1 });
  // the node recovers: Retry plans
  await page.evaluate(() => window.__optimize.update({ node: "ok" }));
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(optimizeBtn(page)).toBeEnabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await calls(page)).toMatchObject({ revalidate: 2, nodeUtxo: 2 });
  expect(errors).toEqual([]);
});

test("UTXO read with no answer, direct read lists no entries array: query-failed", async ({
  page,
}) => {
  await stubClipboard(page);
  const errors = await open(page, "account=A&signer=A&utxo=no-data&node=none");
  await expect(page.getByRole("alert")).toHaveText(`Error: ${QUERY_FAILED}`);
  const report = await copyLogs(page);
  expect(report).toMatchObject({
    code: "utxo-query-failed",
    utxoQuery: "no-data",
    utxoFallback: "no-data",
  });
  expect(report).not.toHaveProperty("cause");
  expect(errors).toEqual([]);
});

test("UTXO read with no answer, direct read lists entries: plans from the fallback", async ({
  page,
}) => {
  await stubClipboard(page);
  const errors = await open(
    page,
    "account=A&signer=A&utxo=no-data&node=ok&submit=fail",
  );
  const txRow = page
    .locator("span", { hasText: /^Transactions$/ })
    .locator("..");
  await expect(txRow).toContainText("3");
  await expect(page.getByRole("alert")).toHaveCount(0);
  // the fallback ran once, and its 200 entries are what was planned
  expect(await calls(page)).toMatchObject({ revalidate: 1, nodeUtxo: 1 });
  const plans = await page.evaluate(() => window.__optimize.state().plans);
  expect(plans.map((p) => p.entries)).toEqual([200]);
  // the run log names the source: the failure page's report
  await optimizeBtn(page).click();
  await expect(page.getByText("Optimization Incomplete")).toBeVisible();
  const report = await copyLogs(page);
  expect(report).toMatchObject({
    utxoQuery: "no-data",
    utxoFallback: "ok",
    fetchedCount: 200,
    liveCount: 200,
    entriesBefore: 200,
    total: 3,
  });
  expect(errors).toEqual([]);
});

test("signer does not own the address: mismatch before any UTXO read, failed read or not", async ({
  page,
}) => {
  await stubClipboard(page);
  const errors = await open(page, "account=A&signer=B&utxo=no-data&node=fail");
  await expect(page.getByRole("alert")).toContainText(MISMATCH);
  await expect(page.getByText(QUERY_FAILED)).toHaveCount(0);
  const report = await copyLogs(page);
  expect(report).toMatchObject({
    stage: "plan:signer-check",
    signerCheck: "mismatch",
    utxoQuery: "not-run",
  });
  expect(report).not.toHaveProperty("utxoFallback");
  expect(report).not.toHaveProperty("code");
  expect(await calls(page)).toMatchObject({ revalidate: 0, nodeUtxo: 0 });
  expect(errors).toEqual([]);
});

for (const [path, query] of [
  ["the revalidation", ""],
  ["the fallback", "&utxo=no-data"],
] as const) {
  test(`spent outpoints are filtered out of a read from ${path}`, async ({
    page,
  }) => {
    await stubClipboard(page);
    const errors = await open(
      page,
      `account=A&signer=A&spent=100&submit=fail${query}`,
    );
    // 200 listed, the first 100 spent: 100 left, 2 transactions
    const txRow = page
      .locator("span", { hasText: /^Transactions$/ })
      .locator("..");
    await expect(txRow).toContainText("2");
    const { plans, calls } = await page.evaluate(() => {
      const { plans, calls } = window.__optimize.state();
      return { plans, calls };
    });
    expect(plans.map((p) => p.entries)).toEqual([100]);
    const planned = plans[0].plan!.chunks.flatMap((c) => c.inputs);
    const spent = new Set(
      Array.from(
        { length: 100 },
        (_, i) => `${(i + 1).toString(16).padStart(64, "0")}:0`,
      ),
    );
    expect(planned.length).toBeGreaterThan(0);
    expect(planned.filter((o) => spent.has(o))).toEqual([]);
    expect(calls.nodeUtxo).toBe(query ? 1 : 0);
    await optimizeBtn(page).click();
    await expect(page.getByText("Optimization Incomplete")).toBeVisible();
    const report = await copyLogs(page);
    expect(report).toMatchObject({
      utxoQuery: query ? "no-data" : "ok",
      fetchedCount: 200,
      spentOutpointsCount: 100,
      liveCount: 100,
    });
    expect(errors).toEqual([]);
  });
}

test("no-entries on a Retry whose round spent everything: the report counts the filtered entries", async ({
  page,
}) => {
  await stubClipboard(page);
  const errors = await open(page, "account=A&signer=A&spent=all");
  await expect(page.getByRole("alert")).toHaveText(`Error: ${NO_ENTRIES}`);
  const report = await copyLogs(page);
  expect(report).toMatchObject({
    code: "no-entries",
    utxoQuery: "ok",
    fetchedCount: 200,
    spentOutpointsCount: 200,
    liveCount: 0,
  });
  expect(errors).toEqual([]);
});

test("a signer failure before the query: the report says the query never ran", async ({
  page,
}) => {
  await stubClipboard(page);
  const errors = await open(page, "account=A&signer=fail");
  await expect(page.getByRole("alert")).toContainText(
    "Could not read the signing key's address",
  );
  const report = await copyLogs(page);
  expect(report.utxoQuery).toBe("not-run");
  expect(report).not.toHaveProperty("code");
  expect(errors).toEqual([]);
});

test("a UTXO query error whose .cause getter throws: the banner shows, Retry stays, Copy logs has the raw error", async ({
  page,
}) => {
  await stubClipboard(page);
  const errors = await open(page, "account=A&signer=A&utxo=hostile");
  await expect(page.getByRole("alert")).toHaveText("Error: node went away");
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  // the full report cannot be built from this error: the fallback is copied
  const report = await copyLogs(page);
  expect(report).toMatchObject({
    flow: "optimize-funds-plan",
    reportBuildFailed: true,
    stage: "plan:utxo-query",
    error: "Error: node went away",
    signerCheck: "ok",
    utxoQuery: "threw",
    walletType: "hot",
    networkId: "mainnet",
  });
  expect(report.omitted).toContain("cause");
  expect(report).not.toHaveProperty("fetchedCount");
  expect(errors).toEqual([]);
});

test("UTXO query error naming the address: Copy logs carries it scrubbed", async ({
  page,
}) => {
  await stubClipboard(page);
  const errors = await open(page, "account=A&signer=A&utxo=node");
  // copyLogs asserts no "kaspa:" survives; this error really carries one
  const report = await copyLogs(page);
  expect(report.error).toBe("Error: getUtxosByAddresses failed for [ADDRESS]");
  expect(errors).toEqual([]);
});

test("no-entries, then Retry once the node lists entries: plans, and Copy logs goes", async ({
  page,
}) => {
  const errors = await open(page, "account=A&signer=A&entries=0");
  await expect(page.getByRole("button", { name: "Copy logs" })).toBeVisible();
  await page.evaluate(() => {
    const { addresses, update, state } = window.__optimize;
    update({ entryCounts: { ...state().entryCounts, [addresses.A]: 200 } });
  });
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(optimizeBtn(page)).toBeEnabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Copy logs" })).toHaveCount(0);
  expect((await calls(page)).revalidate).toBe(2);
  expect(errors).toEqual([]);
});

test("a plan failure: the report marks what the run never reached as absent, not zero", async ({
  page,
}) => {
  await stubClipboard(page);
  const errors = await open(page, "account=A&signer=fail");
  const report = await copyLogs(page);
  expect(report).toMatchObject({
    flow: "optimize-funds-plan",
    stage: "plan:signer-check",
    signerCheck: "unavailable",
    utxoQuery: "not-run",
    rpcUrl: "wss://stub.invalid",
    extensionVersion: "0.0.0-harness",
  });
  expect(report.cause).toContain("Keyring is locked");
  for (const field of ["fetchedCount", "liveCount", "total", "submitted"]) {
    expect(report).not.toHaveProperty(field);
    expect(String(report.absent).split(",")).toContain(field);
  }
  expect(errors).toEqual([]);
});

// The surfaces after Optimize is pressed: cancelled before the first
// transaction, and the real token-operation-failed page.

test("cancelled before the first transaction: Copy logs says nothing was paid", async ({
  page,
}) => {
  await stubClipboard(page);
  const errors = await open(page, "account=A&signer=A&hold=1");
  await optimizeBtn(page).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.evaluate(() => window.__optimize.update({ holdRound: false }));
  await expect(page.getByText("Optimization cancelled")).toBeVisible();
  const report = await copyLogs(page);
  expect(report).toMatchObject({
    flow: "optimize-funds-cancelled",
    error: "none",
    stage: "sweep:ended",
    cancelled: true,
    signerMatchesPlan: true,
    total: 3,
    submitted: 0,
    rejected: 0,
    feePaid: "0",
    summary: "0 of 3 transactions sent · stopped before sending · nothing paid",
    walletType: "hot",
  });
  const c = await calls(page);
  expect(c.signTx).toBe(0);
  expect(c.submit).toBe(0);
  expect(errors).toEqual([]);
});

test("node rejects the round: the failure page's Copy logs is the screen's report, with the node's reason", async ({
  page,
}) => {
  await stubClipboard(page);
  const errors = await open(page, "account=A&signer=A&submit=fail");
  await optimizeBtn(page).click();
  await expect(page.getByText("Optimization Incomplete")).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy logs" })).toHaveCount(1);
  const report = await copyLogs(page);
  expect(report).toMatchObject({
    flow: "optimize-funds-sweep",
    stage: "sweep:ended",
    lastError: "Error: rejected by the stub node",
    signerMatchesPlan: true,
    isLegacy: false,
    total: 3,
    submitted: 0,
    rejected: 1,
    feePaid: "0",
    entriesBefore: 200,
    utxoQuery: "ok",
    fetchedCount: 200,
  });
  // one source of truth: the page copies exactly what the screen built
  const text = await page.evaluate(
    () => (window as unknown as { __clip: string }).__clip,
  );
  expect(text).toBe((await failed(page))?.logs);
  expect(errors).toEqual([]);
});

// A submit the node never answers: the production rate limiter drops a frame
// over its quota without a reply, and the screen stayed at that percentage.
test("the node stops answering: the round ends by itself, and Try again leaves the unconfirmed UTXOs out", async ({
  page,
}) => {
  await stubClipboard(page);
  await page.clock.install();
  // 400 entries plan 5 transactions
  const errors = await open(page, "account=A&signer=A&entries=400&hang=1");
  await optimizeBtn(page).click();
  // each unanswered submit is given up after 20 s
  for (const unconfirmed of [1, 2]) {
    await expect
      .poll(async () => (await calls(page)).submit)
      .toBe(1 + unconfirmed);
    await page.clock.fastForward(21_000);
    await expect(
      page.getByText(
        `1 of 5 transactions accepted by the node · 0 rejected · ${unconfirmed} unconfirmed`,
      ),
    ).toBeVisible();
  }
  await expect(page.getByText("/5 transactions")).toBeVisible();
  await expect(page.getByText("60%")).toBeVisible();
  await page.clock.fastForward(21_000);
  await expect(page.getByText("Optimization Incomplete")).toBeVisible();
  await expect(
    page.getByText(
      /^1 of 5 transactions accepted by the node · 0 rejected · 3 unconfirmed · stopped after 3 failures in a row · fee paid [\d.]+ KAS$/,
    ),
  ).toBeVisible();
  await expect(
    page.getByText("no answer from the node within 20 s"),
  ).toBeVisible();
  await expect(page.getByText("They may still be accepted")).toBeVisible();
  const report = await copyLogs(page);
  expect(report).toMatchObject({
    flow: "optimize-funds-sweep",
    error: "none",
    stage: "sweep:ended",
    total: 5,
    submitted: 1,
    rejected: 0,
    unconfirmed: 3,
    submitTimeouts: 3,
    cancelled: false,
    stopReason: "failure-streak",
    lastError: "no answer from the node within 20 s",
  });
  expect(report.elapsedMs).toBeGreaterThanOrEqual(60_000);
  // the one accepted submit, never the 20 s an unanswered one was waited for
  expect(report.slowestSubmitMs).toBeGreaterThanOrEqual(0);
  expect(report.slowestSubmitMs).toBeLessThan(20_000);
  // four submits are the burst: none was held back
  expect(report.pacedWaitMs).toBe(0);
  expect(await calls(page)).toMatchObject({ signTx: 4, submit: 4 });
  // the node still lists all 400: 80 spent, 240 of unknown fate, 80 left
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(
    page.getByText(
      "The UTXOs this round can spend already fit in a single transaction. 320 UTXOs are inputs of earlier submitted or unconfirmed transactions and stay out of this round.",
      { exact: true },
    ),
  ).toBeVisible();
  expect(
    await page.evaluate(() =>
      window.__optimize.state().plans.map((plan) => plan.entries),
    ),
  ).toEqual([400, 80]);
  expect(errors).toEqual([]);
});

for (const [answered, summary] of [
  [
    1,
    /^1 of 3 transactions accepted by the node · 0 rejected · 1 unconfirmed · fee paid /,
  ],
  // the only transaction sent may still pay its fee: not "Nothing was paid"
  [
    0,
    /^0 of 3 transactions accepted by the node · stopped before any was confirmed · 1 unconfirmed$/,
  ],
] as const) {
  test(`cancel while submit ${answered + 1} has no answer: the failure page shows at once`, async ({
    page,
  }) => {
    await stubClipboard(page);
    const errors = await open(page, `account=A&signer=A&hang=${answered}`);
    await optimizeBtn(page).click();
    await expect
      .poll(async () => (await calls(page)).submit)
      .toBe(answered + 1);
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByText("Optimization Incomplete")).toBeVisible({
      timeout: 2_000,
    });
    await expect(page.getByText(summary)).toBeVisible();
    await expect(page.getByText("They may still be accepted")).toBeVisible();
    await expect(page.getByText("Optimization cancelled")).toHaveCount(0);
    expect(await copyLogs(page)).toMatchObject({
      stage: "sweep:ended",
      submitted: answered,
      unconfirmed: 1,
      submitTimeouts: 0,
      cancelled: true,
      stopReason: "cancelled",
    });
    expect((await calls(page)).submit).toBe(answered + 1);
    expect(errors).toEqual([]);
  });
}

test("the card says sent until a transaction is unconfirmed, then accepted by the node", async ({
  page,
}) => {
  await page.clock.install();
  // 5 transactions: accepted, rejected, then no answer
  const errors = await open(
    page,
    "account=A&signer=A&entries=400&reject=2&hang=2",
  );
  await optimizeBtn(page).click();
  await expect(
    page.getByText("1 of 5 transactions sent · 1 rejected", { exact: true }),
  ).toBeVisible();
  await expect.poll(async () => (await calls(page)).submit).toBe(3);
  await page.clock.fastForward(21_000);
  await expect(
    page.getByText(
      "1 of 5 transactions accepted by the node · 1 rejected · 1 unconfirmed",
      { exact: true },
    ),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("a signing error whose .cause getter throws: the failure page still copies the raw error", async ({
  page,
}) => {
  await stubClipboard(page);
  const errors = await open(page, "account=A&signer=A&sign=hostile");
  await optimizeBtn(page).click();
  // the report cannot be built, and the navigation still happens
  await expect(page.getByText("Optimization Incomplete")).toBeVisible();
  await expect(page.getByText("device went away")).toBeVisible();
  const report = await copyLogs(page);
  expect(report).toMatchObject({
    flow: "optimize-funds-sweep",
    reportBuildFailed: true,
    stage: "sweep:sign-submit",
    error: "Error: device went away",
    signerMatchesPlan: true,
    total: 3,
    submitted: 0,
    rejected: 0,
  });
  expect(report.omitted).toContain("cause");
  expect(await calls(page)).toMatchObject({ signTx: 1, submit: 0 });
  expect(errors).toEqual([]);
});

// The real useUtxoEntries on real SWR (vite mode "real-utxo") over the stub
// node: which SWR behaviours make the revalidation give no answer, and what
// the screen reports for each. The 2.64.0 report read: stage plan:build,
// utxoQuery no-data, no fetchedCount, code no-entries.
test.describe("real SWR revalidation", () => {
  let realBase: string;
  let realServer: http.Server;
  test.beforeAll(async () => {
    ({ server: realServer, base: realBase } = await serveHarness(
      "real-utxo",
      "kastle-optimize-funds-real-utxo",
    ));
  });
  test.afterAll(() => realServer?.close());
  const openReal = async (page: Page, query: string) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${realBase}/?${query}`);
    return errors;
  };

  test("the node rejects every read: SWR swallows it, the screen says it could not read", async ({
    page,
  }) => {
    await stubClipboard(page);
    const errors = await openReal(page, "account=A&signer=A&index=3&node=fail");
    await expect(page.getByRole("alert")).toHaveText(`Error: ${QUERY_FAILED}`);
    const report = await copyLogs(page);
    expect(report).toMatchObject({
      stage: "plan:utxo-query",
      code: "utxo-query-failed",
      signerCheck: "ok",
      utxoQuery: "no-data",
      utxoFallback: "threw",
      accountIndex: 3,
    });
    expect(report).not.toHaveProperty("fetchedCount");
    expect(errors).toEqual([]);
  });

  test("a reconnect while the first read is in flight: SWR never asks the node, the fallback does", async ({
    page,
  }) => {
    await stubClipboard(page);
    const errors = await openReal(
      page,
      "account=A&signer=A&index=3&drop=check&delay=500&submit=fail",
    );
    await expect(optimizeBtn(page)).toBeEnabled();
    // the mount read, then the fallback: the bound mutate made no request
    expect((await calls(page)).nodeUtxo).toBe(2);
    await optimizeBtn(page).click();
    await expect(page.getByText("Optimization Incomplete")).toBeVisible();
    const report = await copyLogs(page);
    expect(report).toMatchObject({
      utxoQuery: "no-data",
      utxoFallback: "ok",
      fetchedCount: 200,
    });
    expect(errors).toEqual([]);
  });

  test("the node lists nothing for the planned address: no-entries, a different signature", async ({
    page,
  }) => {
    await stubClipboard(page);
    const errors = await openReal(
      page,
      "account=A&signer=A&index=3&node=empty",
    );
    await expect(page.getByRole("alert")).toHaveText(`Error: ${NO_ENTRIES}`);
    const report = await copyLogs(page);
    expect(report).toMatchObject({
      stage: "plan:build",
      code: "no-entries",
      utxoQuery: "ok",
      fetchedCount: 0,
    });
    expect(report).not.toHaveProperty("utxoFallback");
    expect(errors).toEqual([]);
  });
});
