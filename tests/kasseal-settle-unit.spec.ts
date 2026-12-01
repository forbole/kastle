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
        async get(key: string) {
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

  test("expires instead of settling forever: unseen past 10 min, or anything past 30 min", async () => {
    open(["tx1"]);
    await activity.recordKassealActivity(record());
    expect(
      await pending.settlePendingKasseal(
        PAIR,
        answers({}),
        at(pending.KASSEAL_UNSEEN_GIVE_UP_MS),
      ),
    ).toBe("expired");
    expect(PAIR in store).toBe(false);
    expect((await activity.getKassealActivity())[0].state).toBe("expired");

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
    ).toBe("expired");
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
    expect(rows).toEqual([{ ...chain, providerId: "kasseal" }, other]);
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
