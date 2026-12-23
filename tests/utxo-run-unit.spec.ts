import { expect, test } from "@playwright/test";
import type { CombinePlan } from "@/lib/consolidate";
import type { OptimizeRunLog } from "@/lib/optimize-logs";
import type { CombineRecord } from "@/lib/utxo/combine-history";
import type { InFlightEntry } from "@/lib/utxo/in-flight";
import type { IUtxoEntry, RpcClient, Transaction } from "@/wasm/core/kaspa";
import { loadBundle } from "./utxo-modules";
import { virtualClock } from "./virtual-clock";

// runCombine around the real engine, plan, signatures and stores: what a combine
// that ends in any other way than planned leaves behind, and what it says.

type Modules = Pick<typeof import("@/lib/utxo/run"), "runCombine"> &
  Pick<typeof import("@/lib/consolidate"), "outpointKey" | "planCombine"> &
  Pick<
    typeof import("@/wasm/core/kaspa"),
    "payToAddressScript" | "PrivateKey" | "signTransaction"
  > & { store: Map<string, unknown> };

const NETWORK = "mainnet";
const KEY = "b7e151628aed2a6abf7158809cf4f3c762e7160f38b4da56a784d9045190cfef";

let m: Modules;
let own: string;
let set: Map<string, unknown>["set"];
test.beforeAll(async () => {
  m = await loadBundle<Modules>("utxo-run", [
    `export { runCombine } from "@/lib/utxo/run";`,
    `export { outpointKey, planCombine } from "@/lib/consolidate";`,
    `export { payToAddressScript, PrivateKey, signTransaction } from "@/wasm/core/kaspa";`,
    `export { store } from "wxt/storage";`,
  ]);
  own = new m.PrivateKey(KEY).toPublicKey().toAddress(NETWORK).toString();
  set = m.store.set;
});

const { warn } = console;
let warnings: unknown[][];
test.beforeEach(() => {
  m.store.clear();
  m.store.set = set;
  warnings = [];
  console.warn = (...args: unknown[]) => void warnings.push(args);
});
test.afterEach(() => {
  console.warn = warn;
});

/** `count` transactions of two inputs each. */
const planOf = (count: number): Promise<CombinePlan> => {
  const entries = Array.from({ length: count * 2 }, (_, i) => ({
    address: own,
    outpoint: {
      transactionId: (i + 1).toString(16).padStart(64, "0"),
      index: 0,
    },
    amount: 206_040_000n,
    scriptPublicKey: m.payToAddressScript(own),
    blockDaaScore: 1_000n,
    isCoinbase: false,
  })) as unknown as IUtxoEntry[];
  return m.planCombine({
    entries,
    selected: entries.map((e) => m.outpointKey(e.outpoint)),
    accountAddresses: [own],
    changeAddress: own,
    networkId: NETWORK,
    virtualDaaScore: 1_000_000n,
    inputsPerTransaction: 2,
  });
};

const OVERVIEW = () => `local:cache:utxoOverview:${NETWORK}:${own}`;
/** What is stored of the inputs in flight, by outpoint key. */
const inFlight = () =>
  Object.fromEntries(
    ((m.store.get("session:utxo-in-flight") ?? []) as InFlightEntry[]).map(
      ({ key, state }) => [key, state],
    ),
  );
const inputsOf = (
  plan: CombinePlan,
  states: Record<number, InFlightEntry["state"]>,
) =>
  Object.fromEntries(
    Object.entries(states).flatMap(([i, state]) =>
      plan.parts[Number(i)].inputKeys.map((key) => [key, state]),
    ),
  );
const recorded = () =>
  ((m.store.get("local:utxo_combine_history") ?? []) as CombineRecord[]).map(
    ({ txid }) => txid,
  );
const idsOf = (plan: CombinePlan, ...indexes: number[]) =>
  indexes.map((i) => plan.parts[i].id);

type Answer = "accept" | "reject" | "silence";
/**
 * Runs `plan` against a node that gives `answers[n]` to submit n, and accepts
 * the ones after them. `cancelAt`: Cancel is pressed while that submit waits;
 * `onSign(n)` runs while the signer has transaction n.
 */
async function run(
  plan: CombinePlan,
  answers: Answer[] = [],
  {
    cancelAt,
    onSign,
  }: {
    cancelAt?: number;
    onSign?: (n: number, cancel: () => void) => void;
  } = {},
) {
  // so that a run that clears it can be told
  m.store.set(OVERVIEW(), {});
  const clock = virtualClock();
  const log: OptimizeRunLog = {};
  const progress: number[] = [];
  let isCanceled = false;
  let signs = 0;
  const submitted: string[] = [];
  const running = m
    .runCombine({
      plan,
      signer: {
        getAddress: async () => own,
        signTx: async (transaction: Transaction) => {
          onSign?.(signs++, () => (isCanceled = true));
          return m.signTransaction(transaction, [KEY], true);
        },
      },
      rpcClient: {
        isConnected: true,
        submitTransaction: async ({
          transaction,
        }: {
          transaction: Transaction;
        }) => {
          const n = submitted.push(transaction.id) - 1;
          if (n === cancelAt) isCanceled = true;
          if (answers[n] === "reject") throw new Error("orphan");
          if (answers[n] === "silence") return new Promise<never>(() => {});
          return { transactionId: transaction.id };
        },
      } as unknown as RpcClient,
      networkId: NETWORK,
      log,
      isCanceled: () => isCanceled,
      onProgress: ({ current }) => progress.push(current),
      clock,
    })
    .then((outcome) => ({ outcome }));
  // the stores wait on real timers, the run on the virtual ones
  let ended: Awaited<typeof running> | undefined;
  for (let i = 0; !ended && i < 2_000; i++) {
    await clock.advance(100);
    ended = await Promise.race([
      running,
      new Promise<undefined>((r) => setTimeout(r, 1)),
    ]);
  }
  if (!ended) throw new Error("the run did not end");
  const { outcome } = ended;
  return {
    outcome,
    submitted,
    progress,
    log,
    /** The "Copy logs" text of a failed run. */
    report: outcome.kind === "failed" ? JSON.parse(outcome.logs) : undefined,
    seconds: clock.now() / 1_000,
  };
}

test("all accepted: a success with the plan's counts, everything recorded", async () => {
  const plan = await planOf(3);
  const { outcome, submitted, progress, log } = await run(plan);
  expect(outcome).toEqual({
    kind: "success",
    combinedCount: 6,
    resultCount: 3,
    transactionIds: idsOf(plan, 0, 1, 2),
  });
  expect(submitted).toEqual(idsOf(plan, 0, 1, 2));
  expect(recorded()).toEqual(idsOf(plan, 0, 1, 2));
  expect(inFlight()).toEqual(
    inputsOf(plan, { 0: "submitted", 1: "submitted", 2: "submitted" }),
  );
  expect(progress).toEqual([1, 2, 3, 3]);
  expect(log.stopReason).toBe("completed");
  // Home asks the node again
  expect(m.store.has(OVERVIEW())).toBe(false);
  expect(warnings).toEqual([]);
});

test("accepted, then rejected: failed, and only the accepted one is recorded", async () => {
  const plan = await planOf(2);
  const { outcome, submitted, report } = await run(plan, ["accept", "reject"]);
  expect(outcome.kind).toBe("failed");
  expect(submitted).toHaveLength(2);
  expect(report).toMatchObject({
    flow: "utxo-combine-combine",
    stage: "combine:ended",
    error: "none",
    submitted: 1,
    rejected: 1,
    unconfirmed: 0,
    stopReason: "completed",
    lastError: "Error: orphan",
  });
  expect(recorded()).toEqual(idsOf(plan, 0));
  // the rejected one's inputs are free for the next combine
  expect(inFlight()).toEqual(inputsOf(plan, { 0: "submitted" }));
  expect(m.store.has(OVERVIEW())).toBe(false);
});

test("accepted, then no answer for 20 s: failed, and both are kept out of the next combine", async () => {
  const plan = await planOf(2);
  const { outcome, report, seconds } = await run(plan, ["accept", "silence"]);
  expect(outcome.kind).toBe("failed");
  expect(seconds).toBeGreaterThanOrEqual(20);
  expect(report).toMatchObject({
    submitted: 1,
    rejected: 0,
    unconfirmed: 1,
    submitTimeouts: 1,
    stopReason: "completed",
    lastError: "no answer from the node within 20 s",
  });
  expect(inFlight()).toEqual(
    inputsOf(plan, { 0: "submitted", 1: "unconfirmed" }),
  );
  // it may still land: the history can name it
  expect(recorded()).toEqual(idsOf(plan, 0, 1));
});

test("Cancel while the first submit has no answer: failed, not cancelled early", async () => {
  const plan = await planOf(3);
  const { outcome, submitted, report, seconds } = await run(plan, ["silence"], {
    cancelAt: 0,
  });
  expect(outcome.kind).toBe("failed");
  expect(submitted).toHaveLength(1);
  expect(seconds).toBeLessThan(20);
  expect(report).toMatchObject({
    flow: "utxo-combine-cancelled",
    cancelled: true,
    stopReason: "cancelled",
    submitted: 0,
    unconfirmed: 1,
    submitTimeouts: 0,
  });
  expect(inFlight()).toEqual(inputsOf(plan, { 0: "unconfirmed" }));
  expect(recorded()).toEqual(idsOf(plan, 0));
});

test("Cancel before anything is sent: cancelled early, and nothing is stored", async () => {
  const plan = await planOf(2);
  const { outcome, submitted } = await run(plan, [], {
    onSign: (_, cancel) => cancel(),
  });
  expect(outcome).toEqual({ kind: "cancelled-early" });
  expect(submitted).toEqual([]);
  expect(inFlight()).toEqual({});
  expect(recorded()).toEqual([]);
});

test("three failures in a row stop it, whatever their kind", async () => {
  const plan = await planOf(6);
  const { outcome, submitted, report } = await run(plan, [
    "accept",
    "reject",
    "silence",
    "reject",
  ]);
  expect(outcome.kind).toBe("failed");
  expect(submitted).toHaveLength(4);
  expect(report).toMatchObject({
    submitted: 1,
    rejected: 2,
    unconfirmed: 1,
    stopReason: "failure-streak",
  });
  expect(report.summary).toMatch(
    /^1 of 6 .* stopped after 3 failures in a row/,
  );
  expect(recorded()).toEqual(idsOf(plan, 0, 2));
  expect(inFlight()).toEqual(
    inputsOf(plan, { 0: "submitted", 2: "unconfirmed" }),
  );
});

test("the signer fails after one was accepted: failed, with that one recorded", async () => {
  const plan = await planOf(3);
  const { outcome, submitted, report } = await run(plan, [], {
    onSign: (n) => {
      if (n === 1) throw new Error("Rejected on the device");
    },
  });
  expect(outcome.kind).toBe("failed");
  expect(submitted).toHaveLength(1);
  expect(report).toMatchObject({
    flow: "utxo-combine-combine",
    stage: "combine:sign-submit",
    error: "Error: Rejected on the device",
    stopReason: "error",
    submitted: 1,
  });
  expect(recorded()).toEqual(idsOf(plan, 0));
  expect(inFlight()).toEqual(inputsOf(plan, { 0: "submitted" }));
});

test("Cancel while the second is being signed: it is not sent, the first is recorded", async () => {
  const plan = await planOf(3);
  const { outcome, submitted, report } = await run(plan, [], {
    onSign: (n, cancel) => {
      if (n === 1) cancel();
    },
  });
  expect(outcome.kind).toBe("failed");
  expect(submitted).toEqual(idsOf(plan, 0));
  expect(report).toMatchObject({
    flow: "utxo-combine-cancelled",
    stopReason: "cancelled",
    submitted: 1,
    unconfirmed: 0,
  });
  expect(recorded()).toEqual(idsOf(plan, 0));
  expect(inFlight()).toEqual(inputsOf(plan, { 0: "submitted" }));
});

test("a history that cannot be written stops nothing, and the warning names no address", async () => {
  m.store.set = function (this: Map<string, unknown>, key, value) {
    if (key === "local:utxo_combine_history") {
      throw new Error(`no room for ${own}`);
    }
    return set.call(this, key, value);
  };
  const { outcome } = await run(await planOf(1));
  expect(outcome.kind).toBe("success");
  expect(warnings).toEqual([
    ["Could not record a combine transaction", "Error: no room for [ADDRESS]"],
  ]);
});

test.describe("no write of the inputs in flight succeeds", () => {
  const NOT_STORED =
    "QuarantineError: Could not store the UTXOs in use: Error: Session storage quota bytes exceeded.";
  test.beforeEach(() => {
    m.store.set = function (this: Map<string, unknown>, key, value) {
      if (key.startsWith("session:")) {
        throw new Error("Session storage quota bytes exceeded.");
      }
      return set.call(this, key, value);
    };
  });

  test("the only transaction accepted: a success, and a warning", async () => {
    const plan = await planOf(1);
    const { outcome, log } = await run(plan);
    expect(outcome).toEqual({
      kind: "success",
      combinedCount: 2,
      resultCount: 1,
      transactionIds: idsOf(plan, 0),
    });
    expect(log).toMatchObject({
      stopReason: "completed",
      lastError: NOT_STORED,
    });
    expect(warnings).toEqual([[NOT_STORED]]);
    expect(recorded()).toEqual(idsOf(plan, 0));
  });

  test("the only transaction left unanswered: failed", async () => {
    const plan = await planOf(1);
    const { outcome, report } = await run(plan, ["silence"]);
    expect(outcome.kind).toBe("failed");
    expect(report).toMatchObject({ unconfirmed: 1, lastError: NOT_STORED });
  });

  test("more to send: it stops after the first, and failed", async () => {
    const plan = await planOf(3);
    const { outcome, submitted, report } = await run(plan);
    expect(outcome.kind).toBe("failed");
    expect(submitted).toHaveLength(1);
    expect(report).toMatchObject({
      stopReason: "quarantine-failed",
      submitted: 1,
      lastError: NOT_STORED,
    });
    expect(recorded()).toEqual(idsOf(plan, 0));
  });
});
