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
  reportError,
  runConsolidation,
  isUnknownSubmitOutcome,
  SUBMIT_TIMEOUT_TEXT,
  type SweepClock,
  UNKNOWN_SUBMIT_OUTCOMES,
} from "@/lib/consolidate";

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

  test("each transaction's inputs are stored before the next one is signed", async () => {
    const log: string[] = [];
    let n = 0;
    const result = await runConsolidation(
      planned(3),
      {
        ...owned,
        signTx: async (tx: any) => (log.push(`sign ${tx.id}`), tx),
      },
      {
        submitTransaction: async () => {
          if (n++ === 1) throw new Error("WebSocket disconnected");
          return { transactionId: `id${n}` };
        },
      } as any,
      {
        ...ownerOpts(),
        quarantine: async (keys, state) => {
          await new Promise((r) => setTimeout(r, 5));
          log.push(`stored ${keys} ${state}`);
        },
      },
    );
    expect(log).toEqual([
      "sign 0",
      "stored tx0:0 submitted",
      "sign 1",
      "stored tx1:0 unconfirmed",
      "sign 2",
      "stored tx2:0 submitted",
    ]);
    expect(result).not.toHaveProperty("stopReason");
  });

  test("a rejected transaction has nothing to store", async () => {
    const stored: string[] = [];
    let n = 0;
    await runConsolidation(
      planned(3),
      signer,
      {
        submitTransaction: async () => {
          if (n++ === 1) throw new Error("orphan");
          return { transactionId: `id${n}` };
        },
      } as any,
      {
        ...ownerOpts(),
        quarantine: async (keys) => void stored.push(...keys),
      },
    );
    expect(stored).toEqual(["tx0:0", "tx2:0"]);
  });

  test("inputs that cannot be stored stop the round; what was sent keeps its count", async () => {
    for (const isAnswered of [true, false]) {
      let submits = 0;
      let signs = 0;
      const reported: number[] = [];
      const result = await runConsolidation(
        planned(5),
        { ...owned, signTx: async (tx: any) => (signs++, tx) },
        {
          submitTransaction: async () => {
            if (++submits === 2 && !isAnswered) {
              throw new Error("WebSocket disconnected");
            }
            return { transactionId: `id${submits}` };
          },
        } as any,
        {
          ...ownerOpts(),
          quarantine: async () => {
            if (submits === 2) {
              throw new Error(`quota exceeded storing ${"ab".repeat(32)}:0`);
            }
          },
          onTransaction: (p) => reported.push(p.submitted + p.unconfirmed),
        },
      );
      expect([submits, signs]).toEqual([2, 2]);
      expect(result).toMatchObject({
        submitted: isAnswered ? 2 : 1,
        unconfirmed: isAnswered ? 0 : 1,
        rejected: 0,
        cancelled: false,
        stopReason: "quarantine-failed",
        spentOutpoints: ["tx0:0", "tx1:0"],
      });
      expect(result.lastError).toMatch(/^Error: quota exceeded storing /);
      expect(result.lastError).not.toContain("abab");
      expect(String(result.feePaid)).toBe(isAnswered ? "2000" : "1000");
      // the one that stopped it is reported too: the history names it
      expect(reported).toEqual([1, 2]);
      expect(classifyConsolidation({ ...result, failed: false })).toBe(
        "incomplete",
      );
    }
  });

  // Three transactions; the last one's inputs cannot be stored. `answer(n)` is
  // what the node does with the nth submit.
  const lastNotStored = async (answer: (n: number) => void) => {
    let n = 0;
    const result = await runConsolidation(
      planned(3),
      signer,
      {
        submitTransaction: async () => {
          answer(++n);
          return { transactionId: `id${n}` };
        },
      } as any,
      {
        ...ownerOpts(),
        quarantine: async ([key]) => {
          if (key === "tx2:0") throw new Error("quota exceeded");
        },
      },
    );
    expect(n).toBe(3);
    // nothing was left to send: it did not stop for this
    expect(result).not.toHaveProperty("stopReason");
    // and it is still on record
    expect(result).toMatchObject({
      quarantineFailed: true,
      lastError: "Error: quota exceeded",
    });
    return {
      result,
      outcome: classifyConsolidation({ ...result, failed: false }),
    };
  };

  test("every transaction accepted, the last one's inputs not stored: a success", async () => {
    const { result, outcome } = await lastNotStored(() => {});
    expect(outcome).toBe("success");
    expect(result).toMatchObject({
      submitted: 3,
      rejected: 0,
      unconfirmed: 0,
      cancelled: false,
      transactionIds: ["id1", "id2", "id3"],
      spentOutpoints: ["tx0:0", "tx1:0", "tx2:0"],
    });
    expect(String(result.feePaid)).toBe("3000");
  });

  test("one transaction not accepted, the last one's inputs not stored: incomplete", async () => {
    const refused = await lastNotStored((n) => {
      if (n === 2) throw new Error("orphan");
    });
    expect(refused.outcome).toBe("incomplete");
    expect(refused.result).toMatchObject({ submitted: 2, rejected: 1 });

    const unanswered = await lastNotStored((n) => {
      if (n === 3) throw new Error("WebSocket disconnected");
    });
    expect(unanswered.outcome).toBe("incomplete");
    expect(unanswered.result).toMatchObject({ submitted: 2, unconfirmed: 1 });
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

  test("summary says when the UTXOs in use could not be stored", () => {
    expect(
      describeRound({
        submitted: 2,
        rejected: 0,
        total: 5,
        feePaid: "0.2",
        stopReason: "quarantine-failed",
      }),
    ).toBe(
      "2 of 5 transactions sent · 0 rejected · stopped: the UTXOs in use could not be stored · fee paid 0.2 KAS",
    );
    // after the last one it stopped nothing
    expect(
      describeRound({
        submitted: 5,
        rejected: 0,
        total: 5,
        feePaid: "0.5",
        quarantineFailed: true,
      }),
    ).toBe(
      "5 of 5 transactions sent · 0 rejected · the UTXOs in use could not be stored · fee paid 0.5 KAS",
    );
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
});
