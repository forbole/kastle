import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { expect, test } from "@playwright/test";
import type { PendingTransaction } from "@/wasm/core/kaspa";
import type { IUtxoEntry } from "@/wasm/core/kaspa";
import init, { ConnectStrategy, PrivateKey } from "@/wasm/core/kaspa";
import {
  buildRoundReport,
  classifyConsolidation,
  describeRound,
  loadLiveEntries,
  OPTIMIZE_FEE_THRESHOLD_SOMPI,
  reportError,
  runConsolidation,
  isUnknownSubmitOutcome,
  shouldOfferOptimize,
  SUBMIT_TIMEOUT_TEXT,
  type SweepClock,
  UNCONFIRMED_NOTE,
  UNKNOWN_SUBMIT_OUTCOMES,
} from "@/lib/consolidate";
import { describeTokenOperationError } from "@/lib/token-operation-error";
import * as optimizeLogsModule from "@/lib/optimize-logs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const nodeRequire = createRequire(import.meta.url);
const React = nodeRequire("react");
const { renderToStaticMarkup } = nodeRequire("react-dom/server");

/** Transpiles real component source and evaluates it with `stubs` as its imports. */
function loadModule(file: string, stubs: Record<string, unknown>) {
  const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  });
  const module = { exports: {} as any };
  new Function("require", "module", "exports", outputText)(
    (id: string) => stubs[id] ?? {},
    module,
    module.exports,
  );
  return module.exports;
}

const MASS_ERROR = new Error("Storage mass exceeds maximum");

// The address every stub round is planned for, and the one each stub signer
// reports: the ownership check passes, so these tests test what they did.
let OWNER = "";
const owned = { getAddress: () => OWNER };
const ownerOpts = () => ({ ownerAddress: OWNER });
test.beforeAll(async () => {
  await init({
    module_or_path: fs.readFileSync(
      path.join(__dirname, "../assets/kaspa_bg.wasm"),
    ),
  });
  OWNER = new PrivateKey(
    "b7e151628aed2a6abf7158809cf4f3c762e7160f38b4da56a784d9045190cfef",
  )
    .toPublicKey()
    .toAddress("mainnet")
    .toString();
});

// `count` one-input transactions: transaction i spends txi:0, fee 1,000 sompi
const planned = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    transaction: {
      id: i,
      inputs: [
        {
          previousOutpoint: { transactionId: `tx${i}`, index: 0 },
          signatureScript: "00",
        },
      ],
    },
    feeAmount: 1_000n,
  })) as unknown as PendingTransaction[];
const signer = { ...owned, signTx: async (tx: any) => tx };

test.describe("optimize prompt visibility", () => {
  test("threshold is 0.1 KAS", () => {
    expect(String(OPTIMIZE_FEE_THRESHOLD_SOMPI)).toBe("10000000");
  });

  test("shown for a mass error, hot wallet and ledger", () => {
    for (const walletType of ["mnemonic", "ledger"]) {
      expect(
        shouldOfferOptimize({
          planError: MASS_ERROR,
          feeSompi: 0n,
          walletType,
        }),
      ).toBe(true);
    }
  });

  test("shown for a fee at or above the threshold", () => {
    expect(
      shouldOfferOptimize({
        planError: undefined,
        feeSompi: OPTIMIZE_FEE_THRESHOLD_SOMPI,
        walletType: "mnemonic",
      }),
    ).toBe(true);
  });

  test("hidden for an ordinary send", () => {
    expect(
      shouldOfferOptimize({
        planError: undefined,
        feeSompi: 2_036n,
        walletType: "mnemonic",
      }),
    ).toBe(false);
  });

  test("hidden for a ledger wallet whose only signal is a high fee", () => {
    expect(
      shouldOfferOptimize({
        planError: undefined,
        feeSompi: OPTIMIZE_FEE_THRESHOLD_SOMPI * 2n,
        walletType: "ledger",
      }),
    ).toBe(false);
  });

  test("hidden for a non-fragmentation plan error", () => {
    expect(
      shouldOfferOptimize({
        planError: new Error("RPC disconnected"),
        feeSompi: OPTIMIZE_FEE_THRESHOLD_SOMPI * 2n,
        walletType: "mnemonic",
      }),
    ).toBe(false);
  });
});

test.describe("optimize confirm state", () => {
  const { OptimizeFundsConfirm } = loadModule(
    "components/screens/full-pages/OptimizeFunds.tsx",
    {
      react: React,
      "react/jsx-runtime": nodeRequire("react/jsx-runtime"),
      "@/wasm/core/kaspa": {
        sompiToKaspaString: (sompi: bigint) => (Number(sompi) / 1e8).toString(),
      },
    },
  );
  const render = (isLedger: boolean) =>
    renderToStaticMarkup(
      React.createElement(OptimizeFundsConfirm, {
        entriesBefore: 11_449,
        entriesAfter: 144,
        transactionCount: 144,
        feeSompi: 2_870_000_000n,
        isLedger,
        canConfirm: true,
        onConfirm: () => {},
      }),
    ) as string;

  test("shows 144 transactions and the entry counts", () => {
    const html = render(false);
    expect(html).toContain("11,449");
    expect(html).toContain(">144<");
    expect(html).toContain("28.7 KAS");
    expect(html).not.toContain("approvals on your Ledger");
  });

  test("ledger wallet shows the approval line", () => {
    expect(render(true)).toContain(
      "144 transactions · 144 approvals on your Ledger",
    );
  });
});

test.describe("optimize run loop", () => {
  test("calls back once per planned transaction", async () => {
    const calls: number[] = [];
    let signed = 0;
    const result = await runConsolidation(
      planned(5),
      { ...owned, signTx: async (tx: any) => (signed++, tx) },
      { submitTransaction: async () => ({ transactionId: "id" }) } as any,
      { ...ownerOpts(), onTransaction: (p) => calls.push(p.submitted) },
    );
    expect(calls).toEqual([1, 2, 3, 4, 5]);
    expect(result.transactionIds).toHaveLength(5);
    expect(signed).toBe(5);
    expect(result.submitted).toBe(5);
    expect(String(result.feePaid)).toBe("5000");
  });

  test("a rejected submit increments rejected and continues", async () => {
    let n = 0;
    const result = await runConsolidation(
      planned(3),
      signer,
      {
        submitTransaction: async () => {
          if (n++ === 1)
            throw new Error("already spent by transaction in the mempool");
          return { transactionId: `id${n}` };
        },
      } as any,
      ownerOpts(),
    );
    expect(result.submitted).toBe(2);
    // the accepted ones only, in order
    expect(result.transactionIds).toEqual(["id1", "id3"]);
    expect(result.unconfirmedTransactionIds).toEqual([]);
    expect(result.rejected).toBe(1);
    expect(String(result.feePaid)).toBe("2000");
    // only submitted inputs are spent; the rejected chunk's stay plannable
    expect(result.spentOutpoints).toEqual(["tx0:0", "tx2:0"]);
    expect(result.cancelled).toBe(false);
  });

  test("a signing failure stops the round", async () => {
    await expect(
      runConsolidation(
        planned(3),
        {
          ...owned,
          signTx: async () => Promise.reject(new Error("rejected on device")),
        },
        { submitTransaction: async () => ({ transactionId: "id" }) } as any,
        ownerOpts(),
      ),
    ).rejects.toThrow("rejected on device");
  });

  test("cancel stops before the next transaction", async () => {
    let calls = 0;
    const result = await runConsolidation(
      planned(4),
      signer,
      { submitTransaction: async () => ({ transactionId: "id" }) } as any,
      {
        ...ownerOpts(),
        isCanceled: () => calls >= 2,
        onTransaction: () => calls++,
      },
    );
    expect(result.submitted).toBe(2);
    expect(result.cancelled).toBe(true);
  });

  test("a cancel pressed during the last transaction is not a cancel", async () => {
    let calls = 0;
    const result = await runConsolidation(
      planned(2),
      signer,
      { submitTransaction: async () => ({ transactionId: "id" }) } as any,
      {
        ...ownerOpts(),
        isCanceled: () => calls >= 2,
        onTransaction: () => calls++,
      },
    );
    expect(result.submitted).toBe(2);
    expect(result.cancelled).toBe(false);
  });
});

// A node that stops answering: the production rate limiter drops a frame over
// its quota without a reply, and each such submit used to hold the round.
test.describe("optimize sweep against a silent node", () => {
  /** Timers that fire only when advance() reaches them. */
  const virtualClock = () => {
    let time = 0;
    let lastId = 0;
    const timers = new Map<unknown, { at: number; fn: () => void }>();
    const flush = () => new Promise<void>((r) => setImmediate(r));
    return {
      now: () => time,
      setTimeout: (fn: () => void, ms: number) => {
        timers.set(++lastId, { at: time + ms, fn });
        return lastId;
      },
      clearTimeout: (id: unknown) => void timers.delete(id),
      pending: () => timers.size,
      flush,
      advance: async (ms: number) => {
        const end = time + ms;
        await flush();
        for (;;) {
          const [next] = [...timers]
            .filter(([, timer]) => timer.at <= end)
            .sort(([, a], [, b]) => a.at - b.at);
          if (!next) break;
          const [id, { at, fn }] = next;
          timers.delete(id);
          time = at;
          fn();
          await flush();
        }
        time = end;
      },
    } satisfies SweepClock & Record<string, unknown>;
  };

  type Answer = "ok" | "hang" | "reject" | number | Error;
  /** A round of `count`; `answer(n)`: the node's to submit n, a number in ms. */
  const sweep = (
    count: number,
    answer: (n: number) => Answer,
    { rpc = {}, signTx = async (tx: any) => tx } = {},
  ) => {
    const clock = virtualClock();
    const state = { signs: 0, canceled: false, reports: 0 };
    const starts: number[] = [];
    const reported: string[][] = [];
    const hung: {
      resolve: (v: unknown) => void;
      reject: (e: Error) => void;
    }[] = [];
    const client = {
      submitTransaction: () => {
        const what = answer(starts.length);
        starts.push(clock.now());
        const done = { transactionId: "id" };
        if (what === "ok") return Promise.resolve(done);
        if (what === "reject") return Promise.reject(new Error("orphan"));
        if (what instanceof Error) return Promise.reject(what);
        return new Promise((resolve, reject) => {
          if (what === "hang") hung.push({ resolve, reject });
          else clock.setTimeout(() => resolve(done), what);
        });
      },
      ...rpc,
    };
    const run = runConsolidation(
      planned(count),
      { ...owned, signTx: (tx: any) => (state.signs++, signTx(tx)) },
      client as any,
      {
        ...ownerOpts(),
        clock,
        isCanceled: () => state.canceled,
        onTransaction: (p) => reported.push(p.spentOutpoints),
      },
    );
    // Without bigints (a failing assertion on one crash-loops the worker), and
    // "still waiting" instead of a hang when the round has not ended.
    const outcome = run.then(
      ({ feePaid, ...result }) => ({ ...result, feePaid: String(feePaid) }),
      (error: Error) => ({ threw: error.message, cause: error.cause }),
    );
    const ended = () =>
      Promise.race([outcome, clock.flush().then(() => "still waiting")]);
    return { clock, state, starts, reported, hung, ended };
  };
  const spent = (...ids: number[]) => ids.map((id) => `tx${id}:0`);

  test("an unanswered submit ends after 20 s, unconfirmed, and the round goes on", async () => {
    const s = sweep(3, (n) => (n === 1 ? "hang" : "ok"));
    await s.clock.advance(19_999);
    expect(await s.ended()).toBe("still waiting");
    expect(s.starts).toHaveLength(2);
    await s.clock.advance(1);
    expect(await s.ended()).toMatchObject({
      submitted: 2,
      rejected: 0,
      unconfirmed: 1,
      submitTimeouts: 1,
      cancelled: false,
      feePaid: "2000",
      lastError: "no answer from the node within 20 s",
      // the unanswered one's inputs too: a retry must not spend them again
      spentOutpoints: spent(0, 1, 2),
    });
    expect(await s.ended()).not.toHaveProperty("stopReason");
    expect(s.clock.pending()).toBe(0);
  });

  test("three failures in a row stop the round, timeouts and rejections alike", async () => {
    for (const [answers, unconfirmed, rejected] of [
      [["ok", "hang", "hang", "hang"], 3, 0],
      [["ok", "reject", "reject", "reject"], 0, 3],
      [["ok", "hang", "reject", "hang"], 2, 1],
    ] as [Answer[], number, number][]) {
      const s = sweep(10, (n) => answers[n] ?? "ok");
      await s.clock.advance(60_000);
      expect(await s.ended()).toMatchObject({
        submitted: 1,
        rejected,
        unconfirmed,
        submitTimeouts: unconfirmed,
        cancelled: false,
        stopReason: "failure-streak",
      });
      expect(s.starts).toHaveLength(4);
      expect(s.state.signs).toBe(4);
      expect(s.reported).toHaveLength(4);
    }
  });

  test("a success resets the streak", async () => {
    const s = sweep(7, (n) => (n % 3 === 0 ? "ok" : "hang"));
    await s.clock.advance(80_000);
    expect(await s.ended()).toMatchObject({ submitted: 3, unconfirmed: 4 });
    expect(await s.ended()).not.toHaveProperty("stopReason");
    expect(s.starts).toHaveLength(7);
  });

  test("a first submit without an answer stops the round, its inputs spent", async () => {
    const s = sweep(144, () => "hang");
    await s.clock.advance(20_000);
    expect(await s.ended()).toMatchObject({
      submitted: 0,
      unconfirmed: 1,
      feePaid: "0",
      stopReason: "first-failure",
      spentOutpoints: spent(0),
    });
    expect(s.starts).toHaveLength(1);
  });

  test("instant answers: four submits at once, then one every 250 ms, inside the node's quota", async () => {
    const s = sweep(12, () => "ok");
    await s.clock.advance(2_000);
    expect(await s.ended()).toMatchObject({
      submitted: 12,
      pacedWaitMs: 2_000,
    });
    expect(s.starts).toEqual([
      0, 0, 0, 0, 250, 500, 750, 1_000, 1_250, 1_500, 1_750, 2_000,
    ]);
    // the limiter's bucket: 10 messages, 10 more per second; each submit costs
    // two, itself and the balance read its acceptance triggers
    let [tokens, last] = [10, 0];
    for (const at of s.starts) {
      tokens = Math.min(10, tokens + (at - last) / 100) - 2;
      last = at;
      expect(tokens).toBeGreaterThanOrEqual(0);
    }
  });

  test("answers slower than the interval: no added wait", async () => {
    const s = sweep(5, () => 300);
    await s.clock.advance(1_500);
    expect(await s.ended()).toMatchObject({
      submitted: 5,
      pacedWaitMs: 0,
      slowestSubmitMs: 300,
    });
    expect(s.starts).toEqual([0, 300, 600, 900, 1_200]);
  });

  test("cancel during a pending submit ends the round within 100 ms, its inputs spent", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", onUnhandled);
    try {
      for (const settle of ["resolve", "reject"] as const) {
        const s = sweep(5, (n) => (n === 2 ? "hang" : "ok"));
        await s.clock.advance(5_000);
        expect(await s.ended()).toBe("still waiting");
        s.state.canceled = true;
        await s.clock.advance(100);
        const result = await s.ended();
        expect(result).toMatchObject({
          submitted: 2,
          unconfirmed: 1,
          submitTimeouts: 0,
          cancelled: true,
          feePaid: "2000",
          spentOutpoints: spent(0, 1, 2),
        });
        expect(result).not.toHaveProperty("stopReason");
        expect(s.clock.pending()).toBe(0);
        // the node's late answer changes nothing
        const reports = s.reported.length;
        if (settle === "resolve") s.hung[0].resolve({ transactionId: "id" });
        else s.hung[0].reject(new Error("late"));
        await s.clock.advance(1_000);
        expect(await s.ended()).toEqual(result);
        expect(s.reported).toHaveLength(reports);
        expect(s.starts).toHaveLength(3);
      }
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  test("cancel while a submit waits for its slot, or while the signer signs: nothing more is sent", async () => {
    const paced = sweep(10, () => "ok");
    await paced.clock.flush();
    // the fifth is signed and held back until 250 ms
    expect(paced.starts).toHaveLength(4);
    paced.state.canceled = true;
    await paced.clock.advance(100);
    expect(await paced.ended()).toMatchObject({
      submitted: 4,
      unconfirmed: 0,
      cancelled: true,
      spentOutpoints: spent(0, 1, 2, 3),
    });
    await paced.clock.advance(1_000);
    expect(paced.starts).toHaveLength(4);

    let release = () => {};
    const signing = sweep(3, () => "ok", {
      signTx: (tx: any) => new Promise((r) => (release = () => r(tx))),
    });
    await signing.clock.flush();
    signing.state.canceled = true;
    release();
    expect(await signing.ended()).toMatchObject({
      submitted: 0,
      unconfirmed: 0,
      cancelled: true,
      spentOutpoints: [],
    });
    expect(signing.starts).toEqual([]);
  });

  test("a signing failure after an unanswered submit: the last report carries its inputs", async () => {
    const s = sweep(5, (n) => (n === 1 ? "hang" : "ok"), {
      signTx: async (tx: any) => {
        if (tx.id === 2) throw new Error("keyring locked");
        return tx;
      },
    });
    await s.clock.advance(20_000);
    expect(await s.ended()).toMatchObject({ threw: "keyring locked" });
    expect(s.reported.at(-1)).toEqual(spent(0, 1));
  });

  // as the WASM client words every failed call, the node's refusals included
  const wrapped = (text: string) =>
    new Error(`RPC Server (remote error) -> ${text}`);
  const REFUSED = `Rejected transaction ${"a".repeat(64)}: transaction ${"a".repeat(64)} is already in the mempool`;

  test("a submit whose connection was lost is unconfirmed, a node's refusal is rejected", async () => {
    for (const text of ["RPC request timeout", "WebSocket disconnected"]) {
      const s = sweep(3, (n) => (n === 1 ? wrapped(text) : "ok"));
      expect(await s.ended()).toMatchObject({
        submitted: 2,
        rejected: 0,
        unconfirmed: 1,
        // only our own 20 s timer counts here
        submitTimeouts: 0,
        feePaid: "2000",
        lastError: `Error: RPC Server (remote error) -> ${text}`,
        // the node may have it: a retry must not spend its input again
        spentOutpoints: spent(0, 1, 2),
      });
    }
    const refused = sweep(3, (n) => (n === 1 ? wrapped(REFUSED) : "ok"));
    expect(await refused.ended()).toMatchObject({
      submitted: 2,
      rejected: 1,
      unconfirmed: 0,
      spentOutpoints: spent(0, 2),
    });
  });

  test("lost connections count for both stop rules", async () => {
    const lost = wrapped("WebSocket disconnected");
    const streak = sweep(10, (n) => (n === 0 ? "ok" : lost));
    expect(await streak.ended()).toMatchObject({
      submitted: 1,
      unconfirmed: 3,
      stopReason: "failure-streak",
      spentOutpoints: spent(0, 1, 2, 3),
    });
    expect(streak.starts).toHaveLength(4);
    const first = sweep(144, () => lost);
    expect(await first.ended()).toMatchObject({
      submitted: 0,
      rejected: 0,
      unconfirmed: 1,
      stopReason: "first-failure",
      spentOutpoints: spent(0),
    });
    expect(first.starts).toHaveLength(1);
  });

  test("which submit errors leave the outcome unknown", () => {
    const wasm = fs.readFileSync(
      path.join(__dirname, "../assets/kaspa_bg.wasm"),
    );
    for (const text of UNKNOWN_SUBMIT_OUTCOMES) {
      // a WASM upgrade that rewords one must be seen here
      expect(wasm.includes(text), text).toBe(true);
      for (const error of [
        wrapped(text),
        wrapped(text).message,
        new Error(text),
        text,
      ]) {
        expect(isUnknownSubmitOutcome(error), text).toBe(true);
      }
    }
    for (const error of [
      wrapped(REFUSED),
      wrapped(
        "Rejected transaction x: at least one outpoint of the transaction is lacking a matching UTXO entry",
      ),
      // raised before anything is posted: never sent
      wrapped("WebSocket -> WebSocket is not connected"),
      // a node's reason that quotes one of the texts
      wrapped("Rejected transaction x: connection is closed"),
      new Error("orphan"),
      undefined,
    ]) {
      expect(isUnknownSubmitOutcome(error), String(error)).toBe(false);
    }
  });

  test("a cancel just before the reconnect answers: nothing is signed", async () => {
    let connected = () => {};
    const s = sweep(3, () => "ok", {
      rpc: {
        isConnected: false,
        connect: () => new Promise<void>((r) => (connected = r)),
      },
    });
    // between two polls, so only the check after the reconnect can see it
    await s.clock.advance(150);
    s.state.canceled = true;
    connected();
    expect(await s.ended()).toMatchObject({
      submitted: 0,
      unconfirmed: 0,
      cancelled: true,
      spentOutpoints: [],
    });
    expect(s.state.signs).toBe(0);
    expect(s.starts).toEqual([]);
  });

  test("a reconnect without an answer ends after 15 s, or on cancel", async () => {
    let fail: (error: Error) => void = () => {};
    const rpc = {
      isConnected: false,
      connect: () => new Promise((_, reject) => (fail = reject)),
    };
    const s = sweep(3, () => "ok", { rpc });
    await s.clock.advance(14_999);
    expect(await s.ended()).toBe("still waiting");
    await s.clock.advance(1);
    expect(await s.ended()).toEqual({
      threw: "the node connection dropped; nothing further was sent",
      cause: "no answer to the reconnect within 15 s",
    });
    // late, and nobody is waiting: no unhandled rejection
    fail(new Error("WebSocket closed"));
    await s.clock.flush();
    expect(s.starts).toEqual([]);
    expect(s.clock.pending()).toBe(0);

    const cancelled = sweep(3, () => "ok", { rpc });
    await cancelled.clock.advance(1_000);
    cancelled.state.canceled = true;
    await cancelled.clock.advance(100);
    expect(await cancelled.ended()).toMatchObject({
      submitted: 0,
      cancelled: true,
    });
    expect(cancelled.state.signs).toBe(0);
  });
});

test.describe("optimize outcome", () => {
  const outcome = (
    submitted: number,
    rejected: number,
    cancelled = false,
    failed = false,
  ) => classifyConsolidation({ submitted, rejected, cancelled, failed });

  test("success only when submitted, none rejected, not cancelled", () => {
    expect(outcome(144, 0)).toBe("success");
    expect(outcome(1, 0)).toBe("success");
  });

  test("zero submitted is never success", () => {
    for (const rejected of [0, 1, 144]) {
      for (const cancelled of [false, true]) {
        for (const failed of [false, true]) {
          expect(outcome(0, rejected, cancelled, failed)).not.toBe("success");
        }
      }
    }
  });

  test("partial rejection is incomplete", () => {
    expect(outcome(1, 143)).toBe("incomplete");
    expect(outcome(0, 144)).toBe("incomplete");
  });

  test("a cancel or a signing failure after a submit is incomplete", () => {
    expect(outcome(3, 0, true)).toBe("incomplete");
    expect(outcome(3, 0, false, true)).toBe("incomplete");
    expect(outcome(0, 0, false, true)).toBe("incomplete");
  });

  test("a cancel before the first submit is cancelled-early", () => {
    expect(outcome(0, 0, true)).toBe("cancelled-early");
  });

  test("an unconfirmed transaction is neither success nor nothing paid", () => {
    const unconfirmed = (submitted: number, cancelled: boolean) =>
      classifyConsolidation({
        submitted,
        rejected: 0,
        unconfirmed: 1,
        cancelled,
        failed: false,
      });
    expect(unconfirmed(0, true)).toBe("incomplete");
    expect(unconfirmed(5, false)).toBe("incomplete");
  });
});

test.describe("optimize retry entries", () => {
  const entry = (transactionId: string, index = 0) =>
    ({ outpoint: { transactionId, index } }) as unknown as IUtxoEntry;

  test("plans from the revalidated set, minus inputs already submitted", async () => {
    const cached = [entry("spent-a"), entry("spent-b"), entry("kept")];
    let revalidations = 0;
    const live = await loadLiveEntries(async () => {
      revalidations++;
      // the node no longer lists spent-a; spent-b is still unaccepted
      return [entry("spent-b"), entry("kept"), entry("fresh")];
    }, ["spent-a:0", "spent-b:0"]);
    expect(revalidations).toBe(1);
    expect(live.map((e) => e.outpoint.transactionId)).toEqual([
      "kept",
      "fresh",
    ]);
    expect(live).not.toContain(cached[0]);
  });
});

test.describe("optimize ledger connect step", () => {
  const render = (ledgerSigner: unknown) => {
    const { default: OptimizeFunds } = loadModule(
      "components/screens/full-pages/OptimizeFunds.tsx",
      {
        react: React,
        "react/jsx-runtime": nodeRequire("react/jsx-runtime"),
        "react-router-dom": {
          useNavigate: () => () => {},
          useLocation: () => ({ state: null }),
        },
        "@/wasm/core/kaspa": { sompiToKaspaString: String },
        "@/lib/consolidate": { classifyConsolidation, loadLiveEntries },
        "@/hooks/useKasFeeEstimate": {
          useUtxoEntries: () => ({ mutate: async () => [] }),
        },
        "@/hooks/useRpcClientStateful": () => ({
          rpcClient: {},
          networkId: "mainnet",
          isConnected: true,
        }),
        "@/hooks/wallet/useWalletManager": () => ({
          wallet: { type: "ledger" },
          account: { address: "kaspa:qtest" },
        }),
        "@/hooks/wallet/useKaspaHotWalletSigner": () => ({
          signTx: () => {},
          getAddress: async () => "kaspa:qtest",
        }),
        "@/hooks/wallet/useKaspaLedgerSigner": () => ledgerSigner,
        "@/components/screens/ledger-connect/LedgerConnectForSign": () =>
          React.createElement("div", { "data-testid": "ledger-connect" }),
        "@/components/GeneralHeader.tsx": () => null,
        "@/assets/images/carriage.png": "carriage.png",
      },
    );
    return renderToStaticMarkup(React.createElement(OptimizeFunds)) as string;
  };

  test("a ledger wallet without a signer shows the connect step", () => {
    const html = render(undefined);
    expect(html).toContain('data-testid="ledger-connect"');
    expect(html).not.toContain("Optimize</button>");
  });

  test("a connected ledger skips the connect step", () => {
    expect(
      render({ signTx: () => {}, getAddress: async () => "kaspa:qtest" }),
    ).not.toContain("ledger-connect");
  });
});

test.describe("optimize diagnostics", () => {
  test("a first rejection carries the node's reason and stops the round", async () => {
    let submits = 0;
    const result = await runConsolidation(
      planned(144),
      signer,
      {
        submitTransaction: async () => {
          submits++;
          throw new Error("transaction mass 101234 exceeds the standard limit");
        },
      } as any,
      ownerOpts(),
    );
    expect(submits).toBe(1);
    expect(result.rejected).toBe(1);
    expect(result.submitted).toBe(0);
    expect(result.lastError).toContain("exceeds the standard limit");
  });

  test("a round that landed one transaction keeps going after a rejection", async () => {
    let n = 0;
    const result = await runConsolidation(
      planned(4),
      signer,
      {
        submitTransaction: async () => {
          if (n++ === 1) throw new Error("orphan");
          return { transactionId: "id" };
        },
      } as any,
      ownerOpts(),
    );
    expect(n).toBe(4);
    expect(result.submitted).toBe(3);
    expect(result.rejected).toBe(1);
    expect(result.lastError).toBe("Error: orphan");
  });

  test("a dropped socket is caught before the first submit", async () => {
    let submits = 0;
    let connects = 0;
    await expect(
      runConsolidation(
        planned(3),
        signer,
        {
          isConnected: false,
          connect: async () => {
            connects++;
            throw new Error("WebSocket closed");
          },
          submitTransaction: async () => (submits++, { transactionId: "id" }),
        } as any,
        ownerOpts(),
      ),
    ).rejects.toThrow(
      expect.objectContaining({
        message: "the node connection dropped; nothing further was sent",
        cause: "Error: WebSocket closed",
      }),
    );
    expect(connects).toBe(1);
    expect(submits).toBe(0);
  });

  test("reconnect is one non-blocking attempt (Fallback, not Retry)", async () => {
    const args: unknown[] = [];
    const client = {
      isConnected: false,
      connect: async (arg: unknown) => {
        args.push(arg);
        client.isConnected = true;
      },
      submitTransaction: async () => ({ transactionId: "id" }),
    };
    const result = await runConsolidation(
      planned(2),
      signer,
      client as any,
      ownerOpts(),
    );
    expect(result.submitted).toBe(2);
    expect(args).toEqual([{ strategy: ConnectStrategy.Fallback }]);
  });

  test("summary counts transactions, not UTXOs", () => {
    expect(
      describeRound({ submitted: 0, rejected: 1, total: 1, feePaid: "0" }),
    ).toBe("0 of 1 transactions sent · all 1 rejected · nothing paid");
    expect(
      describeRound({ submitted: 0, rejected: 1, total: 144, feePaid: "0" }),
    ).toBe(
      "0 of 144 transactions sent · stopped after the first rejection · nothing paid",
    );
    expect(
      describeRound({ submitted: 0, rejected: 0, total: 144, feePaid: "0" }),
    ).toBe(
      "0 of 144 transactions sent · stopped before sending · nothing paid",
    );
    expect(
      describeRound({
        submitted: 97,
        rejected: 47,
        total: 144,
        feePaid: "8.73",
      }),
    ).toBe("97 of 144 transactions sent · 47 rejected · fee paid 8.73 KAS");
  });

  test("summary names unconfirmed transactions and a failure streak", () => {
    const round = { rejected: 0, total: 144, feePaid: "8.73" };
    expect(describeRound({ ...round, submitted: 97, unconfirmed: 1 })).toBe(
      "97 of 144 transactions accepted by the node · 0 rejected · 1 unconfirmed · fee paid 8.73 KAS",
    );
    // none unconfirmed: the wording it always had
    expect(describeRound({ ...round, submitted: 97, unconfirmed: 0 })).toBe(
      "97 of 144 transactions sent · 0 rejected · fee paid 8.73 KAS",
    );
    expect(
      describeRound({
        ...round,
        submitted: 97,
        rejected: 2,
        unconfirmed: 3,
        stopReason: "failure-streak",
      }),
    ).toBe(
      "97 of 144 transactions accepted by the node · 2 rejected · 3 unconfirmed · stopped after 3 failures in a row · fee paid 8.73 KAS",
    );
    // the node may still accept it, so never "nothing paid"
    expect(
      describeRound({
        ...round,
        submitted: 0,
        unconfirmed: 1,
        stopReason: "first-failure",
      }),
    ).toBe(
      "0 of 144 transactions accepted by the node · stopped before any was confirmed · 1 unconfirmed",
    );
    // a first rejection reads as it always did, with its stop reason passed
    expect(
      describeRound({
        ...round,
        submitted: 0,
        rejected: 1,
        unconfirmed: 0,
        stopReason: "first-failure",
      }),
    ).toBe(
      "0 of 144 transactions sent · stopped after the first rejection · nothing paid",
    );
  });

  test("a txid straddling the 300-char cut is redacted, not half-kept", () => {
    const txid = "b".repeat(64);
    // cut-then-scrub would keep a 60-hex prefix the 64-hex redactor misses
    const error = new Error(
      `${"x".repeat(240 - "Error: ".length)}${txid} tail`,
    );
    expect(String(error).slice(0, 300)).toMatch(/b{60}$/);
    const out = reportError(error);
    expect(out.length).toBeLessThanOrEqual(300);
    expect(out).not.toMatch(/[0-9a-f]{32,}/i);
  });

  test("copy control is a native button", () => {
    const { default: ClipboardCopy } = loadModule(
      "components/dashboard/ClipboardCopy.tsx",
      {
        react: React,
        "react/jsx-runtime": nodeRequire("react/jsx-runtime"),
        "tailwind-merge": nodeRequire("tailwind-merge"),
        "usehooks-ts": { useCopyToClipboard: () => [null, async () => true] },
        "react-tooltip": { Tooltip: () => null },
      },
    );
    const icon = renderToStaticMarkup(
      React.createElement(ClipboardCopy, { textToCopy: "x", className: "p-2" }),
    );
    expect(icon).toMatch(
      /^<button type="button" class="p-2" aria-label="Copy">/,
    );
    expect(icon).not.toContain("<a");
    const labelled = renderToStaticMarkup(
      React.createElement(ClipboardCopy, { textToCopy: "x" }, "Copy report"),
    );
    expect(labelled).toMatch(/^<button type="button">.*Copy report<\/button>$/);
  });

  /** The real failure page with `state`; `copied` collects each Copy logs payload. */
  const renderFailed = (state: Record<string, unknown>) => {
    const copied: string[] = [];
    const { TokenOperationFailed } = loadModule(
      "components/screens/full-pages/TokenOperationFailed.tsx",
      {
        react: React,
        "react/jsx-runtime": nodeRequire("react/jsx-runtime"),
        "react-router-dom": { useNavigate: () => () => {} },
        "react-router": { useLocation: () => ({ state }) },
        "@/hooks/kasplex/useTokenInfo": { useTokenInfo: () => ({}) },
        "@/lib/krc20.ts": { applyDecimal: () => ({ toFloat: Number }) },
        "@/hooks/useExtensionUtils.ts": () => ({}),
        "@/lib/token-operation-error": { describeTokenOperationError },
        "@/lib/consolidate": { describeRound, UNCONFIRMED_NOTE },
        "@/lib/optimize-logs": optimizeLogsModule,
        "@/components/dashboard/ClipboardCopy": ({
          textToCopy,
          children,
        }: any) => {
          copied.push(textToCopy);
          return React.createElement("div", null, children);
        },
        "@/components/GeneralHeader": () => null,
        "@/assets/images/fail.png": "fail.png",
      },
    );
    const html = renderToStaticMarkup(
      React.createElement(TokenOperationFailed),
    ) as string;
    return { html, copied };
  };

  test("failure screen shows the reason and copies a scrubbed report", () => {
    const txid = "a".repeat(64);
    const address =
      "kaspa:qpamkvhgh0kzx50gwvvp5xs8ktmqutcy3dfs9dc3w7lm9rq0zs76vf959mmrp";
    const reason = `transaction ${txid} input ${txid}:0 of ${address} is already spent`;
    const report = buildRoundReport({
      extensionVersion: "2.62.1",
      networkId: "mainnet",
      rpcUrl: "wss://node.example/kaspa",
      walletType: "hot",
      total: 144,
      submitted: 0,
      rejected: 1,
      feePaid: "0",
      lastError: reason,
    });
    const { html, copied } = renderFailed({
      op: "optimize",
      submitted: 0,
      rejected: 1,
      total: 144,
      feePaid: "0",
      lastError: report.lastError,
      logs: JSON.stringify(report),
    });
    expect(html).toContain(
      "0 of 144 transactions sent · stopped after the first rejection · nothing paid",
    );
    expect(html).toContain("is already spent");
    expect(html).toContain("Copy logs");
    expect(copied).toHaveLength(1);
    // the screen's text, handed over as it came
    expect(copied[0]).toBe(JSON.stringify(report));
    expect(JSON.parse(copied[0]).rejected).toBe(1);
    expect(copied[0]).toContain("is already spent");
    expect(copied[0]).not.toMatch(/[0-9a-fA-F]{64}/);
    expect(copied[0]).not.toContain("kaspa:q");
    expect(html).not.toMatch(/[0-9a-fA-F]{64}/);
  });

  test("failure screen explains unconfirmed transactions, only when there are any", () => {
    const state = {
      op: "optimize",
      submitted: 134,
      rejected: 0,
      total: 2148,
      feePaid: "12.05",
      lastError: SUBMIT_TIMEOUT_TEXT,
    };
    const { html, copied } = renderFailed({
      ...state,
      unconfirmed: 2,
      stopReason: "failure-streak",
    });
    expect(html).toContain(
      "134 of 2148 transactions accepted by the node · 0 rejected · 2 unconfirmed · stopped after 3 failures in a row · fee paid 12.05 KAS",
    );
    expect(html).toContain("may still be accepted");
    // no logs in the navigation: the fallback keeps the count and the reason
    expect(JSON.parse(copied[0])).toMatchObject({
      unconfirmed: 2,
      stopReason: "failure-streak",
    });
    for (const unconfirmed of [0, undefined]) {
      const plain = renderFailed({ ...state, unconfirmed }).html;
      expect(plain).not.toContain("nconfirmed");
      expect(plain).not.toContain("may still be accepted");
    }
  });

  test("failure screen reached with no logs: Copy logs still hands over the raw error, scrubbed", () => {
    const address =
      "kaspa:qpamkvhgh0kzx50gwvvp5xs8ktmqutcy3dfs9dc3w7lm9rq0zs76vf959mmrp";
    const { html, copied } = renderFailed({
      op: "optimize",
      error: new Error(
        "the node connection dropped; nothing further was sent",
        {
          cause: `WebSocket to ${address} closed`,
        },
      ),
      submitted: 1,
      rejected: 0,
      total: 3,
      feePaid: "0.0001",
    });
    expect(html).toContain("Copy logs");
    expect(copied).toHaveLength(1);
    const report = JSON.parse(copied[0]);
    expect(report).toMatchObject({
      flow: "optimize-funds-sweep",
      reportBuildFailed: true,
      error: "Error: the node connection dropped; nothing further was sent",
      cause: "WebSocket to [ADDRESS] closed",
      submitted: 1,
      total: 3,
      feePaid: "0.0001",
    });
  });
});

test.describe("optimize copy names why UTXOs were skipped", () => {
  const { OptimizeFundsConfirm, describeNoPlan } = loadModule(
    "components/screens/full-pages/OptimizeFunds.tsx",
    {
      react: React,
      "react/jsx-runtime": nodeRequire("react/jsx-runtime"),
      "@/wasm/core/kaspa": {
        sompiToKaspaString: (sompi: bigint) => (Number(sompi) / 1e8).toString(),
      },
    },
  );
  const confirm = (extra: object) =>
    renderToStaticMarkup(
      React.createElement(OptimizeFundsConfirm, {
        entriesBefore: 200,
        entriesAfter: 3,
        transactionCount: 3,
        feeSompi: 30_000_000n,
        isLedger: false,
        canConfirm: true,
        onConfirm: () => {},
        ...extra,
      }),
    ) as string;

  test("both drop reasons and maturityUnknown reach the confirm screen", () => {
    const html = confirm({
      skippedCovenant: 2,
      skippedImmature: 1,
      maturityUnknown: true,
    });
    expect(html).toContain(
      "2 UTXOs carry token state or belong to another key and stay as they are.",
    );
    expect(html).toContain(
      "1 UTXO is a coinbase payout that is not spendable yet and stays out of this round.",
    );
    expect(html).toContain("Coinbase maturity could not be checked");
    expect(html).toContain("the node may refuse the round");
  });

  test("nothing dropped and maturity checked: no skip or maturity copy", () => {
    const html = confirm({});
    expect(html).not.toContain("token state");
    expect(html).not.toContain("coinbase payout");
    expect(html).not.toContain("Coinbase maturity");
  });

  test("no plan, nothing dropped: funds already fit", () => {
    expect(
      describeNoPlan({
        spendable: 40,
        skippedCovenant: 0,
        skippedImmature: 0,
        maturityUnknown: false,
      }),
    ).toBe("Your funds already fit in a single transaction.");
  });

  test("no plan, entries dropped: never claims the funds fit", () => {
    const some = describeNoPlan({
      spendable: 40,
      skippedCovenant: 3,
      skippedImmature: 2,
      maturityUnknown: false,
    });
    expect(some).not.toContain("Your funds already fit");
    expect(some).toContain("3 UTXOs carry token state");
    expect(some).toContain("2 UTXOs are coinbase payouts");
    const all = describeNoPlan({
      spendable: 0,
      skippedCovenant: 5,
      skippedImmature: 0,
      maturityUnknown: false,
    });
    expect(all).toContain("No UTXO can be optimized.");
    expect(all).not.toContain("fit in a single transaction");
  });

  test("no plan on a retry: names the inputs an earlier round sent", () => {
    const screen = {
      spendable: 80,
      skippedCovenant: 0,
      skippedImmature: 0,
      maturityUnknown: false,
    };
    const fits =
      "The UTXOs this round can spend already fit in a single transaction.";
    expect(describeNoPlan(screen, 1_320)).toBe(
      `${fits} 1,320 UTXOs are inputs of earlier submitted or unconfirmed transactions and stay out of this round.`,
    );
    expect(describeNoPlan({ ...screen, skippedCovenant: 2 }, 1)).toBe(
      `${fits} 2 UTXOs carry token state or belong to another key and stay as they are. 1 UTXO is an input of an earlier submitted or unconfirmed transaction and stays out of this round.`,
    );
    expect(describeNoPlan(screen, 0)).toBe(
      "Your funds already fit in a single transaction.",
    );
  });
});
