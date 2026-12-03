import { test, expect } from "@playwright/test";
import { build } from "esbuild";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { KassealTxStatus } from "@/lib/kasseal/api";
import type { SwapActivityRecord } from "@/lib/activity/mappers";
import type { KassealActivityRecord } from "@/lib/kasseal/activity";
import * as activity from "@/lib/kasseal/activity";
import * as pending from "@/lib/kasseal/pending";
import type * as trade from "@/lib/kasseal/trade";

// How a Kasseal attempt leaves its pair, and the Activity row it leaves
// behind. The activity modules reach image assets, which Playwright's loader
// cannot import: esbuild bundles them with assets emptied, as
// kcc20-swap-history-unit.spec.ts does.
type Modules = typeof import("@/lib/activity/kcc20-swap-history") &
  typeof import("@/lib/activity/mappers") &
  typeof import("@/lib/activity/adapters");

let m: Modules;

test.beforeAll(async () => {
  const repo = path.resolve(import.meta.dirname, "..");
  const outfile = path.join(tmpdir(), `kasseal-settle-unit-${process.pid}.mjs`);
  await build({
    stdin: {
      contents: [
        "@/lib/activity/kcc20-swap-history",
        "@/lib/activity/mappers",
        "@/lib/activity/adapters",
      ]
        .map((p) => `export * from ${JSON.stringify(p)};`)
        .join("\n"),
      resolveDir: repo,
      loader: "ts",
    },
    bundle: true,
    platform: "node",
    format: "esm",
    outfile,
    tsconfig: path.join(repo, "tsconfig.json"),
    loader: {
      ".png": "empty",
      ".svg": "empty",
      ".jpg": "empty",
      ".webp": "empty",
      ".css": "empty",
    },
    logLevel: "silent",
  });
  m = (await import(pathToFileURL(outfile).href)) as Modules;
});

/** browser.storage.local in memory, through JSON like the real store. */
let store: Record<string, unknown> = {};
// The worker runs other specs after this one: wxt/storage reads the global
// `browser`, so a stub left behind breaks them. Put the real one back.
const realBrowser = Object.getOwnPropertyDescriptor(globalThis, "browser");
test.afterAll(() => {
  if (realBrowser) Object.defineProperty(globalThis, "browser", realBrowser);
  else delete (globalThis as { browser?: unknown }).browser;
});
test.beforeEach(() => {
  store = {};
  (globalThis as any).browser = {
    storage: {
      local: {
        async get(key: string | null) {
          if (key === null) return structuredClone(store);
          return key in store ? { [key]: structuredClone(store[key]) } : {};
        },
        async set(items: Record<string, unknown>) {
          for (const [k, v] of Object.entries(items))
            store[k] = JSON.parse(JSON.stringify(v));
        },
        async remove(key: string) {
          delete store[key];
        },
      },
    },
  };
});

const ADDRESS = "kaspa:qtrader";
const COV = "AB".repeat(32);
const PAIR = pending.kassealTradeKey("mainnet", ADDRESS, COV);
const T0 = Date.now();
const MIN = 60_000;

/** A stored attempt that posted `posted`, started at T0. */
const open = (posted: string[], startedAt: number | undefined = T0) => {
  store[PAIR] = {
    pinned: ["f1:0"],
    posted,
    intent: { side: "buy", venue: "curve", amount: "1000000000", input: "10" },
    ...(startedAt === undefined ? {} : { startedAt }),
  };
};

const record = (
  over: Partial<KassealActivityRecord> = {},
): KassealActivityRecord => ({
  id: activity.kassealActivityId(PAIR, T0),
  pairKey: PAIR,
  network: "mainnet",
  address: ADDRESS,
  covenantId: COV,
  side: "buy",
  ticker: "KASWAVE",
  decimals: 8,
  amountIn: "1000000000", // 10 KAS
  amountOut: "20000000000", // 200 KASWAVE
  feeSompi: "2000000", // 0.02 KAS
  startedAt: T0,
  txids: ["tx1"],
  state: "open",
  ...over,
});

const answers =
  (by: Record<string, KassealTxStatus["kind"] | Error>) =>
  async (txid: string): Promise<KassealTxStatus> => {
    const a = by[txid] ?? "unknown";
    if (a instanceof Error) throw a;
    return a === "accepted"
      ? { kind: "accepted", txid, acceptingBlueScore: 1 }
      : ({ kind: a, txid } as KassealTxStatus);
  };

const at = (ms: number) => () => T0 + ms;

const sheetOf = (row: SwapActivityRecord) =>
  m.toActivityItem(m.mapSwapActivity(row), {
    logoFor: () => undefined,
    priceFor: () => undefined,
  }).sheet;

test.describe("settlePendingKasseal: the marker", () => {
  test("clears once /tx accepts a POST, and the Activity record lands with that txid", async () => {
    open(["tx1", "tx2"]);
    await activity.recordKassealActivity(record({ txids: ["tx1", "tx2"] }));
    expect(
      await pending.settlePendingKasseal(
        PAIR,
        answers({ tx1: "dropped", tx2: "accepted" }),
        at(MIN),
      ),
    ).toBe("landed");
    expect(PAIR in store).toBe(false);
    const [r] = await activity.getKassealActivity();
    expect(r).toMatchObject({ state: "landed", txHash: "tx2" });
  });

  test("clears once every POST is dead: dropped, script-failed or failed", async () => {
    for (const dead of ["dropped", "script-failed", "failed"] as const) {
      open(["tx1"]);
      await activity.recordKassealActivity(record({ startedAt: T0 + 1 }));
      expect(
        await pending.settlePendingKasseal(
          PAIR,
          answers({ tx1: dead }),
          at(MIN),
        ),
      ).toBe("not-sent");
      expect(PAIR in store).toBe(false);
    }
    const [r] = await activity.getKassealActivity();
    expect(r.state).toBe("not-sent");
  });

  test("an attempt that posted nothing clears at once: nothing can be live", async () => {
    open([]);
    expect(await pending.settlePendingKasseal(PAIR, answers({}), at(0))).toBe(
      "not-sent",
    );
    expect(PAIR in store).toBe(false);
  });

  test("a genuinely pending trade stays pending: in the mempool, inside the hold bound, or one POST still alive", async () => {
    open(["tx1"]);
    // In the mempool well past the unseen bound: /tx has seen it, so it holds.
    for (const kind of ["submitted", "already-in-mempool", "lost-race"]) {
      expect(
        await pending.settlePendingKasseal(
          PAIR,
          answers({ tx1: kind as KassealTxStatus["kind"] }),
          at(pending.KASSEAL_HOLD_MAX_MS - 1),
        ),
      ).toBe("open");
    }
    // Unseen, but not for long enough.
    expect(
      await pending.settlePendingKasseal(
        PAIR,
        answers({}),
        at(pending.KASSEAL_UNSEEN_GIVE_UP_MS - 1),
      ),
    ).toBe("open");
    // One POST dead, the other still unseen: the live one may land.
    open(["tx1", "tx2"]);
    expect(
      await pending.settlePendingKasseal(
        PAIR,
        answers({ tx1: "script-failed" }),
        at(MIN),
      ),
    ).toBe("open");
    // /tx unreachable is no evidence: never "unseen".
    expect(
      await pending.settlePendingKasseal(
        PAIR,
        answers({ tx1: new Error("offline"), tx2: new Error("offline") }),
        at(pending.KASSEAL_UNSEEN_GIVE_UP_MS + MIN),
      ),
    ).toBe("open");
    expect((store[PAIR] as { posted: string[] }).posted).toEqual([
      "tx1",
      "tx2",
    ]);
  });

  test("ends instead of settling forever: unseen past 10 min is not sent, anything past 30 min expires", async () => {
    open(["tx1"]);
    await activity.recordKassealActivity(record());
    expect(
      await pending.settlePendingKasseal(
        PAIR,
        answers({}),
        at(pending.KASSEAL_UNSEEN_GIVE_UP_MS),
      ),
    ).toBe("not-sent");
    expect(PAIR in store).toBe(false);
    expect((await activity.getKassealActivity())[0].state).toBe("not-sent");

    open(["tx1"]);
    expect(
      await pending.settlePendingKasseal(
        PAIR,
        answers({ tx1: "submitted" }),
        at(pending.KASSEAL_HOLD_MAX_MS),
      ),
    ).toBe("expired");
    // A clock that moved back cannot hold the pair either.
    open(["tx1"]);
    expect(
      await pending.settlePendingKasseal(
        PAIR,
        answers({}),
        at(-pending.KASSEAL_HOLD_MAX_MS),
      ),
    ).toBe("not-sent");
    open(["tx1"]);
    expect(
      await pending.settlePendingKasseal(
        PAIR,
        answers({ tx1: "submitted" }),
        at(-pending.KASSEAL_HOLD_MAX_MS),
      ),
    ).toBe("expired");
  });

  test("a marker from before startedAt existed is stamped on first look, then bounded", async () => {
    open(["tx1"], undefined);
    expect(await pending.settlePendingKasseal(PAIR, answers({}), at(0))).toBe(
      "open",
    );
    expect((store[PAIR] as { startedAt: number }).startedAt).toBe(T0);
    expect(
      await pending.settlePendingKasseal(
        PAIR,
        answers({}),
        at(pending.KASSEAL_UNSEEN_GIVE_UP_MS),
      ),
    ).toBe("not-sent");
    expect(PAIR in store).toBe(false);
  });
});

test.describe("Kasseal Activity rows", () => {
  test("a settled swap yields a completed Kasseal row with its amounts, fee and txid", async () => {
    open(["tx1"]);
    await activity.recordKassealActivity(record());
    await pending.settlePendingKasseal(
      PAIR,
      answers({ tx1: "accepted" }),
      at(MIN),
    );
    const rows = m.applyKassealActivity(
      [],
      await activity.getKassealActivity(),
      ADDRESS,
    );
    expect(rows).toEqual([
      {
        id: `kasseal:${PAIR}:${T0}`,
        timestampMs: T0,
        fromSymbol: "KAS",
        toSymbol: "KASWAVE",
        fromAmount: "10",
        toAmount: "200",
        status: "completed",
        txHash: "tx1",
        providerId: "kasseal",
        chainId: rows[0].chainId,
        tokenId: COV.toLowerCase(),
        feeAmount: "0.02",
        feeSymbol: "KAS",
      },
    ]);
    expect(rows[0].chainId).toBeDefined();
    expect(
      sheetOf(rows[0]).details.find((d) => d.label === "Provider")?.value,
    ).toBe("Kasseal");
  });

  test("open shows pending with no out leg; not-sent and expired show failed", () => {
    const sell = record({
      side: "sell",
      amountIn: "20000000000",
      amountOut: "900000000",
    });
    const row = (state: KassealActivityRecord["state"]) =>
      m.kassealSwapRecord({ ...sell, state });
    expect(row("open")).toMatchObject({
      status: "pending",
      fromSymbol: "KASWAVE",
      fromAmount: "200",
      toSymbol: "KAS",
      toAmount: "0",
      txHash: "tx1",
    });
    expect(row("open").feeAmount).toBeUndefined();
    expect(row("not-sent").status).toBe("failed");
    expect(row("expired").status).toBe("failed");
    expect(row("landed")).toMatchObject({
      status: "completed",
      toAmount: "9",
    });
  });

  test("kascov's row for the same txid replaces the local one and names Kasseal", () => {
    const chain: SwapActivityRecord = {
      id: "kcc20:x",
      timestampMs: T0 + 5,
      fromSymbol: "KAS",
      toSymbol: "KASWAVE",
      fromAmount: "10.02",
      toAmount: "200",
      status: "completed",
      txHash: "tx2",
    };
    const other = { ...chain, id: "kcc20:y", txHash: "zz" };
    const rows = m.applyKassealActivity(
      [chain, other],
      [record({ txids: ["tx1", "tx2"], state: "landed", txHash: "tx2" })],
      ADDRESS,
    );
    // kascov's amounts stand; its absent fee takes the record's.
    expect(rows).toEqual([
      { ...chain, providerId: "kasseal", feeAmount: "0.02", feeSymbol: "KAS" },
      other,
    ]);
  });

  test("only this address's mainnet trades show", () => {
    const rows = m.applyKassealActivity(
      [],
      [
        record({ id: "a", address: "kaspa:qother" }),
        record({ id: "b", network: "testnet-10" }),
        record({ id: "c" }),
      ],
      ADDRESS,
    );
    expect(rows.map((r) => r.id)).toEqual(["kasseal:c"]);
  });

  test("a settled record never goes back to open when a late POST write lands", async () => {
    await activity.recordKassealActivity(record());
    await activity.settleKassealActivity(PAIR, "landed", "tx1");
    await activity.recordKassealActivity(record({ txids: ["tx1", "tx2"] }));
    const [r] = await activity.getKassealActivity();
    expect(r).toMatchObject({
      state: "landed",
      txHash: "tx1",
      txids: ["tx1", "tx2"],
    });
  });

  test("records past their TTL and malformed entries are dropped on read", async () => {
    store[activity.KASSEAL_ACTIVITY_KEY] = {
      old: record({
        id: "old",
        startedAt: Date.now() - activity.KASSEAL_ACTIVITY_TTL_MS - 1,
      }),
      bad: { id: "bad" },
      live: record({ id: "live", startedAt: Date.now() }),
    };
    expect((await activity.getKassealActivity()).map((r) => r.id)).toEqual([
      "live",
    ]);
  });
});

test.describe("Kasseal chain rows keep what the wallet knew", () => {
  const chain = (
    over: Partial<SwapActivityRecord> = {},
  ): SwapActivityRecord => ({
    id: "kcc20:x",
    timestampMs: T0 + 5,
    fromSymbol: "KAS",
    toSymbol: "KASWAVE",
    // The KAS leg unresolved: its L1 read failed or fell past the limit.
    fromAmount: "0",
    toAmount: "200",
    status: "completed",
    txHash: "tx1",
    ...over,
  });

  test("a chain row whose KAS amount is unresolved and fee absent takes the record's", () => {
    const [row] = m.applyKassealActivity(
      [chain()],
      [record({ state: "landed", txHash: "tx1" })],
      ADDRESS,
    );
    expect(row).toEqual({
      ...chain(),
      providerId: "kasseal",
      fromAmount: "10",
      feeAmount: "0.02",
      feeSymbol: "KAS",
    });
    expect(
      sheetOf(row).details.find((d) => d.label === "Provider")?.value,
    ).toBe("Kasseal");
  });

  test("a sell's unresolved KAS out leg takes the record's", () => {
    const [row] = m.applyKassealActivity(
      [
        chain({
          fromSymbol: "KASWAVE",
          fromAmount: "200",
          toSymbol: "KAS",
          toAmount: "0",
        }),
      ],
      [
        record({
          side: "sell",
          amountIn: "20000000000",
          amountOut: "900000000",
          state: "open",
        }),
      ],
      ADDRESS,
    );
    expect(row).toMatchObject({
      fromAmount: "200",
      toAmount: "9",
      feeAmount: "0.02",
      providerId: "kasseal",
    });
  });

  test("observed chain values stand over the record's", () => {
    const observed = chain({
      fromAmount: "10.02",
      feeAmount: "0.03",
      feeSymbol: "KAS",
    });
    const [row] = m.applyKassealActivity(
      [observed],
      [record({ state: "landed", txHash: "tx1" })],
      ADDRESS,
    );
    expect(row).toEqual({ ...observed, providerId: "kasseal" });
  });

  test("a record with no fee leaves the fee absent", () => {
    const noFee = { ...record({ state: "landed" }), feeSompi: undefined };
    const [row] = m.applyKassealActivity([chain()], [noFee], ADDRESS);
    expect(row.fromAmount).toBe("10");
    expect(row.feeAmount).toBeUndefined();
  });
});

/** Adds storage.onChanged; `fire` delivers a change as another context's write would. */
function stubOnChanged() {
  const listeners = new Set<(c: object, area: string) => void>();
  (globalThis as any).browser.storage.onChanged = {
    addListener: (l: never) => listeners.add(l),
    removeListener: (l: never) => listeners.delete(l),
  };
  return {
    listeners,
    fire: (changes: object, area = "local") =>
      listeners.forEach((l) => l(changes, area)),
  };
}

test.describe("subscribeKassealActivity", () => {
  test("another context's write reaches a subscriber here", async () => {
    const { listeners, fire } = stubOnChanged();
    let calls = 0;
    const off = activity.subscribeKassealActivity(() => (calls += 1));
    expect(await activity.getKassealActivity()).toEqual([]);

    // The popup writes the record; this module instance never sees the write.
    const r = record();
    store[activity.KASSEAL_ACTIVITY_KEY] = { [r.id]: r };
    fire({ [activity.KASSEAL_ACTIVITY_KEY]: { newValue: { [r.id]: r } } });
    expect(calls).toBe(1);
    expect((await activity.getKassealActivity()).map((x) => x.id)).toEqual([
      r.id,
    ]);

    // Other keys and other areas are not this store.
    fire({ other: { newValue: 1 } });
    fire({ [activity.KASSEAL_ACTIVITY_KEY]: {} }, "sync");
    expect(calls).toBe(1);

    off();
    expect(listeners.size).toBe(0);
  });

  test("a write in this context still reaches it", async () => {
    stubOnChanged();
    let calls = 0;
    const off = activity.subscribeKassealActivity(() => (calls += 1));
    await activity.recordKassealActivity(record());
    expect(calls).toBe(1);
    off();
  });
});

test.describe("watchKassealSettlement: off the swap screen", () => {
  const until = async (cond: () => boolean, ms = 3_000) => {
    const end = Date.now() + ms;
    while (!cond()) {
      if (Date.now() > end) throw new Error("condition never held");
      await new Promise((r) => setTimeout(r, 5));
    }
  };
  const stateOf = async () => (await activity.getKassealActivity())[0]?.state;

  test("an open trade is followed until /tx settles it, then the watch idles", async () => {
    open(["tx1"], Date.now());
    await activity.recordKassealActivity(record({ startedAt: Date.now() }));
    let kind: KassealTxStatus["kind"] = "unknown";
    let reads = 0;
    const stop = pending.watchKassealSettlement((network) => {
      expect(network).toBe("mainnet");
      return async (txid) => {
        reads += 1;
        return answers({ tx1: kind })(txid);
      };
    }, 5);
    await until(() => reads >= 3);
    expect(await stateOf()).toBe("open");
    expect(PAIR in store).toBe(true);

    kind = "dropped";
    let state: string | undefined;
    await until(() => {
      void stateOf().then((s) => (state = s));
      return state === "not-sent";
    });
    expect(PAIR in store).toBe(false);
    // Nothing open: no more /tx reads.
    const after = reads;
    await new Promise((r) => setTimeout(r, 60));
    expect(reads).toBe(after);
    stop();
  });

  test("the unseen bound ends a trade /tx never saw as not sent", async () => {
    open(["tx1"], Date.now() - pending.KASSEAL_UNSEEN_GIVE_UP_MS - 1);
    await activity.recordKassealActivity(record({ startedAt: Date.now() }));
    const stop = pending.watchKassealSettlement(() => answers({}), 5);
    let state: string | undefined;
    await until(() => {
      void stateOf().then((s) => (state = s));
      return state === "not-sent";
    });
    expect(PAIR in store).toBe(false);
    stop();
  });

  test("a pair the swap screen holds is left to it until released", async () => {
    open(["tx1"], Date.now());
    await activity.recordKassealActivity(record({ startedAt: Date.now() }));
    const release = pending.holdKassealPair(PAIR);
    let reads = 0;
    const stop = pending.watchKassealSettlement(
      () => async (txid) => {
        reads += 1;
        return answers({ tx1: "accepted" })(txid);
      },
      5,
    );
    await new Promise((r) => setTimeout(r, 60));
    expect(reads).toBe(0);
    expect(await stateOf()).toBe("open");

    release();
    let state: string | undefined;
    await until(() => {
      void stateOf().then((s) => (state = s));
      return state === "landed";
    });
    expect(PAIR in store).toBe(false);
    stop();
  });

  test("idle with nothing open, a new record wakes it", async () => {
    stubOnChanged();
    let reads = 0;
    const stop = pending.watchKassealSettlement(
      () => async (txid) => {
        reads += 1;
        return answers({ tx1: "accepted" })(txid);
      },
      5,
    );
    await new Promise((r) => setTimeout(r, 30));
    expect(reads).toBe(0);
    open(["tx1"], Date.now());
    await activity.recordKassealActivity(record({ startedAt: Date.now() }));
    let state: string | undefined;
    await until(() => {
      void stateOf().then((s) => (state = s));
      return state === "landed";
    });
    expect(reads).toBeGreaterThan(0);
    stop();
  });
});

// A Kasseal confirm that gave up "busy" after a POST (the SDK's deadline
// passed with no acceptance seen) leaves the marker and an open row. These
// are the ends the root settle watch gives it as the popup opens, with the
// lock and the row agreeing at every step.
test.describe("after a busy give-up: every posted trade gets a definite end", () => {
  const until = async (cond: () => Promise<boolean>, ms = 3_000) => {
    const end = Date.now() + ms;
    while (!(await cond())) {
      if (Date.now() > end) throw new Error("condition never held");
      await new Promise((r) => setTimeout(r, 5));
    }
  };
  const row = async () => (await activity.getKassealActivity())[0];
  /** Lock and row agree: held with Pending, or free with a terminal row. */
  const agree = async () => {
    const r = await row();
    expect(PAIR in store).toBe(r?.state === "open");
  };

  test("a rebuild's mix, first POST dropped and the rebuilt one never seen: held inside the bound, not sent past it", async () => {
    open(["tx1", "tx2"]);
    await activity.recordKassealActivity(record({ txids: ["tx1", "tx2"] }));
    const mix = answers({ tx1: "dropped" });
    expect(
      await pending.settlePendingKasseal(
        PAIR,
        mix,
        at(pending.KASSEAL_UNSEEN_GIVE_UP_MS - 1),
      ),
    ).toBe("open");
    await agree();
    expect(
      await pending.settlePendingKasseal(
        PAIR,
        mix,
        at(pending.KASSEAL_UNSEEN_GIVE_UP_MS),
      ),
    ).toBe("not-sent");
    expect((await row()).state).toBe("not-sent");
    await agree();
    // A rebuilt POST still in the mempool keeps it held: it may land.
    open(["tx1", "tx2"]);
    await activity.recordKassealActivity(
      record({ id: "b", startedAt: T0 + 1, txids: ["tx1", "tx2"] }),
    );
    expect(
      await pending.settlePendingKasseal(
        PAIR,
        answers({ tx1: "dropped", tx2: "submitted" }),
        at(pending.KASSEAL_UNSEEN_GIVE_UP_MS),
      ),
    ).toBe("open");
    await agree();
  });

  test("popup opens on a marker with no Pending row: the watch finds the marker and ends it", async () => {
    // The row already terminal (or never written): before, only rows were swept.
    open(["tx1"], Date.now());
    const stop = pending.watchKassealSettlement(
      () => answers({ tx1: "confirmed" }),
      5,
    );
    await until(async () => !(PAIR in store));
    stop();
  });

  test("popup opens on a Pending row whose marker went: blocked again while /tx says it may land, settled when it confirms", async () => {
    // The popup closed between clearing the marker and settling the row.
    await activity.recordKassealActivity(record({ startedAt: Date.now() }));
    let kind: KassealTxStatus["kind"] = "submitted";
    const stop = pending.watchKassealSettlement(
      () => async (txid) => answers({ tx1: kind })(txid),
      5,
    );
    await until(async () => PAIR in store);
    expect((store[PAIR] as { posted: string[] }).posted).toEqual(["tx1"]);
    expect((await row()).state).toBe("open");
    await agree();
    kind = "confirmed";
    await until(async () => (await row()).state === "landed");
    expect((await row()).txHash).toBe("tx1");
    await until(async () => !(PAIR in store));
    stop();
  });

  test("a Pending row whose marker went and /tx never saw ends not sent past the bound, without re-blocking", async () => {
    await activity.recordKassealActivity(record());
    expect(
      await pending.settlePendingKasseal(
        PAIR,
        answers({}),
        at(pending.KASSEAL_UNSEEN_GIVE_UP_MS),
      ),
    ).toBe("not-sent");
    expect((await row()).state).toBe("not-sent");
    await agree();
  });

  test("the row settles before the lock goes: a failed row write keeps the pair held for the next look", async () => {
    open(["tx1"]);
    await activity.recordKassealActivity(record());
    const local = (globalThis as any).browser.storage.local;
    const set = local.set;
    local.set = async (items: Record<string, unknown>) => {
      if (activity.KASSEAL_ACTIVITY_KEY in items) throw new Error("quota");
      return set(items);
    };
    await expect(
      pending.settlePendingKasseal(PAIR, answers({ tx1: "accepted" }), at(MIN)),
    ).rejects.toThrow("quota");
    expect(PAIR in store).toBe(true);
    expect((await row()).state).toBe("open");
    local.set = set;
    expect(
      await pending.settlePendingKasseal(
        PAIR,
        answers({ tx1: "accepted" }),
        at(MIN),
      ),
    ).toBe("landed");
    expect((await row()).state).toBe("landed");
    await agree();
  });

  test("a /tx read that never answers counts as unanswered: the look returns, the pair stays held", async () => {
    open(["tx1"]);
    await activity.recordKassealActivity(record());
    const hang = () => new Promise<KassealTxStatus>(() => {});
    expect(
      await pending.settlePendingKasseal(
        PAIR,
        hang,
        at(pending.KASSEAL_UNSEEN_GIVE_UP_MS + MIN),
        20,
      ),
    ).toBe("open");
    await agree();
  });

  test("a trade that lands calls the landed subscriber once, wherever it settled", async () => {
    stubOnChanged();
    await activity.recordKassealActivity(
      record({ id: "old", startedAt: T0 - 1, state: "landed" }),
    );
    let landed = 0;
    const off = activity.subscribeKassealLanded(() => (landed += 1));
    open(["tx1"]);
    await activity.recordKassealActivity(record());
    await new Promise((r) => setTimeout(r, 20));
    expect(landed).toBe(0);
    await pending.settlePendingKasseal(
      PAIR,
      answers({ tx1: "confirmed" }),
      at(MIN),
    );
    await until(async () => landed === 1);
    await new Promise((r) => setTimeout(r, 20));
    expect(landed).toBe(1);
    off();
  });
});

// PR #513 review: what each finding pins.
test.describe("review of #513: the lock, the unseen window and the reads", () => {
  const until = async (cond: () => Promise<boolean>, ms = 3_000) => {
    const end = Date.now() + ms;
    while (!(await cond())) {
      if (Date.now() > end) throw new Error("condition never held");
      await new Promise((r) => setTimeout(r, 5));
    }
  };
  const rows = () => activity.getKassealActivity();
  const marker = () =>
    store[PAIR] as
      | { posted: string[]; startedAt?: number; unseenSince?: number }
      | undefined;
  const failActivityWrites = () => {
    const local = (globalThis as any).browser.storage.local;
    const set = local.set;
    local.set = async (items: Record<string, unknown>) => {
      if (activity.KASSEAL_ACTIVITY_KEY in items) throw new Error("quota");
      return set(items);
    };
    return () => (local.set = set);
  };

  test("unseen window (2): an old attempt whose POST just went out is not unseen; not sent only after the full window from that POST", async () => {
    const post = 20 * MIN;
    open(["tx1"]);
    (store[PAIR] as { unseenSince: number }).unseenSince = T0 + post;
    await activity.recordKassealActivity(record());
    // 21 minutes old, one minute since its POST: an `unknown` proves nothing.
    expect(
      await pending.settlePendingKasseal(PAIR, answers({}), at(post + MIN)),
    ).toBe("open");
    expect(
      await pending.settlePendingKasseal(
        PAIR,
        answers({}),
        at(post + pending.KASSEAL_UNSEEN_GIVE_UP_MS - 1),
      ),
    ).toBe("open");
    expect(marker()).toBeDefined();
    expect((await rows())[0].state).toBe("open");
    expect(
      await pending.settlePendingKasseal(
        PAIR,
        answers({}),
        at(post + pending.KASSEAL_UNSEEN_GIVE_UP_MS),
      ),
    ).toBe("not-sent");
    expect(marker()).toBeUndefined();
    expect((await rows())[0].state).toBe("not-sent");
  });

  test("unseen window (2): a live sighting restarts it, and a clock behind it has not seen it pass", async () => {
    open(["tx1"]);
    (store[PAIR] as { unseenSince: number }).unseenSince = T0;
    // Each mempool kind is a sighting: the window restarts at that read.
    for (const [kind, t] of [
      ["already-in-mempool", 2 * MIN],
      ["submitted", 4 * MIN],
    ] as const) {
      expect(
        await pending.settlePendingKasseal(PAIR, answers({ tx1: kind }), at(t)),
      ).toBe("open");
      expect(marker()?.unseenSince).toBe(T0 + t);
    }
    expect(
      await pending.settlePendingKasseal(
        PAIR,
        answers({ tx1: "submitted" }),
        at(5 * MIN),
      ),
    ).toBe("open");
    expect(marker()?.unseenSince).toBe(T0 + 5 * MIN);
    expect(
      await pending.settlePendingKasseal(
        PAIR,
        answers({}),
        at(5 * MIN + pending.KASSEAL_UNSEEN_GIVE_UP_MS - 1),
      ),
    ).toBe("open");
    // The clock moved back behind the sighting: held, not "nothing sent".
    expect(await pending.settlePendingKasseal(PAIR, answers({}), at(MIN))).toBe(
      "open",
    );
    expect(
      await pending.settlePendingKasseal(
        PAIR,
        answers({}),
        at(5 * MIN + pending.KASSEAL_UNSEEN_GIVE_UP_MS),
      ),
    ).toBe("not-sent");
  });

  test("unseen window (2): the confirm's deps stamp it at every POST and at every live /tx read", async () => {
    let wall = 100;
    const attempt: trade.KassealAttempt = {
      posted: [],
      startedAt: T0,
    };
    const seenByInner: string[] = [];
    const deps = pending.kassealMarkerDeps(
      {
        status: async (txid: string) => {
          const kind = txid === "live" ? "submitted" : "unknown";
          return { kind, txid } as KassealTxStatus;
        },
        persist: async (a: trade.KassealAttempt) => {
          seenByInner.push(a.posted.join(","));
        },
      } as unknown as trade.KassealSubmissionDeps,
      PAIR,
      attempt,
      () => wall,
    );
    await deps.persist!({ ...attempt, posted: ["tx1"] });
    expect(marker()).toMatchObject({ posted: ["tx1"], unseenSince: 100 });
    expect(seenByInner).toEqual(["tx1"]);
    attempt.posted.push("tx1");
    wall = 200;
    await deps.status("dark");
    expect(marker()?.unseenSince).toBe(100);
    await deps.status("live");
    expect(marker()?.unseenSince).toBe(200);
    expect(attempt.unseenSince).toBe(200);
    // Settled and cleared elsewhere meanwhile: a later sighting stays off it.
    await pending.clearKassealAttempt(PAIR);
    wall = 300;
    await deps.status("live");
    expect(marker()).toBeUndefined();
  });

  test("orphan (3): the lock is back before /tx is asked, and a marker that appears during the read is never overwritten or cleared", async () => {
    await activity.recordKassealActivity(record());
    let answer!: (s: KassealTxStatus) => void;
    let asked = false;
    const look = pending.settlePendingKasseal(
      PAIR,
      (txid) =>
        new Promise<KassealTxStatus>((r) => {
          asked = true;
          answer = r;
          void txid;
        }),
      at(MIN),
    );
    await until(async () => asked);
    // Held while the read is out: a confirm on the pair is refused.
    expect(marker()).toMatchObject({ posted: ["tx1"], startedAt: T0 });
    expect(
      await pending.createKassealAttempt(PAIR, {
        posted: [],
        startedAt: T0 + 5,
      }),
    ).toBe(false);
    // A newer attempt written over it anyway (its own pinned coins, start).
    await pending.saveKassealAttempt(PAIR, {
      posted: ["tx9"],
      pinned: new Set(["f9:0"]),
      startedAt: T0 + 5,
    });
    await activity.recordKassealActivity(
      record({ id: "newer", startedAt: T0 + 5, txids: ["tx9"] }),
    );
    answer({ kind: "accepted", txid: "tx1", acceptingBlueScore: 1 });
    expect(await look).toBe("landed");
    // The newer trade's marker is whole, and its row keeps its own outcome.
    expect(store[PAIR]).toMatchObject({
      posted: ["tx9"],
      pinned: ["f9:0"],
      startedAt: T0 + 5,
    });
    const byId = Object.fromEntries((await rows()).map((r) => [r.id, r]));
    expect(byId[record().id]).toMatchObject({ state: "landed", txHash: "tx1" });
    expect(byId.newer).toMatchObject({ state: "open" });
    expect(byId.newer.txHash).toBeUndefined();
  });

  test("orphan (3): a confirm is refused while a Pending row with no marker may still land, and free once it settles", async () => {
    await activity.recordKassealActivity(record());
    const fresh = { posted: [], startedAt: T0 + 5 };
    expect(await pending.createKassealAttempt(PAIR, fresh)).toBe(false);
    expect(marker()).toBeUndefined();
    await activity.settleKassealActivity(PAIR, "landed", "tx1");
    expect(await pending.createKassealAttempt(PAIR, fresh)).toBe(true);
    expect(marker()).toMatchObject({ posted: [], startedAt: T0 + 5 });
    // A second create on the held pair is refused.
    expect(
      await pending.createKassealAttempt(PAIR, { posted: [], startedAt: 1 }),
    ).toBe(false);
  });

  test("one attempt's outcome (1/3): settling by its txids leaves another open row on the pair alone", async () => {
    await activity.recordKassealActivity(record());
    await activity.recordKassealActivity(
      record({ id: "b", startedAt: T0 + 1, txids: ["tx2"] }),
    );
    await activity.settleKassealActivity(PAIR, "landed", "tx2", ["tx2"]);
    const byId = Object.fromEntries((await rows()).map((r) => [r.id, r]));
    expect(byId.b).toMatchObject({ state: "landed", txHash: "tx2" });
    expect(byId[record().id].state).toBe("open");
    expect(byId[record().id].txHash).toBeUndefined();
  });

  test("marker discovery (4): a marker saved with no Activity write wakes an idle watch, from this context or another", async () => {
    let reads = 0;
    const stop = pending.watchKassealSettlement(
      () => async (txid) => {
        reads += 1;
        return answers({ tx1: "confirmed", tx2: "confirmed" })(txid);
      },
      5,
    );
    await new Promise((r) => setTimeout(r, 30));
    expect(reads).toBe(0);
    // This context: the confirm's marker save, its Activity writes failed.
    await pending.saveKassealAttempt(PAIR, {
      posted: ["tx1"],
      startedAt: Date.now(),
    });
    await until(async () => !(PAIR in store));
    expect(reads).toBeGreaterThan(0);
    stop();

    // Another context: only storage.onChanged carries the write here.
    const { fire } = stubOnChanged();
    const other = pending.kassealTradeKey("mainnet", ADDRESS, "CD".repeat(32));
    const stop2 = pending.watchKassealSettlement(
      () => answers({ tx2: "confirmed" }),
      5,
    );
    await new Promise((r) => setTimeout(r, 30));
    store[other] = { posted: ["tx2"], startedAt: Date.now() };
    fire({ [other]: { newValue: store[other] } });
    await until(async () => !(other in store));
    stop2();
  });

  test("orphan terminal write (5): a rejected row write leaves the recovered attempt's pair held, then the retry frees it", async () => {
    await activity.recordKassealActivity(record());
    const restore = failActivityWrites();
    await expect(
      pending.settlePendingKasseal(PAIR, answers({ tx1: "accepted" }), at(MIN)),
    ).rejects.toThrow("quota");
    expect(marker()).toMatchObject({ posted: ["tx1"] });
    expect((await rows())[0].state).toBe("open");
    restore();
    expect(
      await pending.settlePendingKasseal(
        PAIR,
        answers({ tx1: "accepted" }),
        at(MIN),
      ),
    ).toBe("landed");
    expect(marker()).toBeUndefined();
    expect((await rows())[0]).toMatchObject({
      state: "landed",
      txHash: "tx1",
    });
  });

  test("timed-out reads (6): the read's AbortSignal fires on timeout and reaches fetch", async () => {
    open(["tx1"]);
    const signals: (AbortSignal | undefined)[] = [];
    expect(
      await pending.settlePendingKasseal(
        PAIR,
        (_txid, signal) => {
          signals.push(signal);
          return new Promise<KassealTxStatus>(() => {});
        },
        at(MIN),
        20,
      ),
    ).toBe("open");
    expect(signals).toHaveLength(1);
    expect(signals[0]?.aborted).toBe(true);

    // The settings network's /tx reader hands the signal to fetch itself.
    const realFetch = globalThis.fetch;
    let init: RequestInit | undefined;
    globalThis.fetch = (async (_url: string, i?: RequestInit) => {
      init = i;
      return new Response("{}", { status: 404 });
    }) as typeof fetch;
    try {
      const abort = new AbortController();
      expect(
        await pending.kassealTxStatusOf("mainnet")!("tx1", abort.signal),
      ).toEqual({ kind: "unknown" });
      expect(init?.signal).toBe(abort.signal);
      // And a timed-out settle aborts that very request.
      open(["tx1"]);
      globalThis.fetch = ((_url: string, i?: RequestInit) =>
        new Promise((_, reject) => {
          init = i;
          i?.signal?.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError")),
          );
        })) as typeof fetch;
      expect(
        await pending.settlePendingKasseal(
          PAIR,
          pending.kassealTxStatusOf("mainnet")!,
          at(MIN),
          20,
        ),
      ).toBe("open");
      expect(init?.signal?.aborted).toBe(true);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test("landed refresh (7): with the first read failed, a landing in the gap still refreshes; one landed before stays silent", async () => {
    stubOnChanged();
    store[activity.KASSEAL_ACTIVITY_KEY] = {
      before: record({
        id: "before",
        startedAt: Date.now() - 2,
        state: "landed",
        settledAt: Date.now() - 1_000,
      }),
      legacy: record({
        id: "legacy",
        startedAt: Date.now() - 3,
        state: "landed",
      }),
    };
    const local = (globalThis as any).browser.storage.local;
    const get = local.get;
    let fail = true;
    local.get = async (key: string | null) => {
      if (fail && key === activity.KASSEAL_ACTIVITY_KEY) {
        fail = false;
        throw new Error("storage busy");
      }
      return get(key);
    };
    let landed = 0;
    const off = activity.subscribeKassealLanded(() => (landed += 1));
    await until(async () => !fail);
    // A write with nothing new landed: silent, the old records are no news.
    await activity.recordKassealActivity(record({ startedAt: Date.now() }));
    await new Promise((r) => setTimeout(r, 20));
    expect(landed).toBe(0);
    off();

    // Again with the first read failed, and a trade landing inside the gap.
    fail = true;
    let landed2 = 0;
    const off2 = activity.subscribeKassealLanded(() => (landed2 += 1));
    await until(async () => !fail);
    await activity.settleKassealActivity(PAIR, "landed", "tx1");
    await until(async () => landed2 === 1);
    await new Promise((r) => setTimeout(r, 20));
    expect(landed2).toBe(1);
    off2();
  });
});
