import { expect, test } from "@playwright/test";
import type { InFlightEntry } from "@/lib/utxo/in-flight";
import type { IUtxoEntry } from "@/wasm/core/kaspa";
import { loadUtxoModules, type UtxoModules } from "./utxo-modules";

let m: UtxoModules;
test.beforeAll(async () => {
  m = await loadUtxoModules("utxo-stores");
});

test.beforeEach(() => m.store.clear());

const NET = "mainnet";
const ME = "kaspa:me";

test.describe("banner trigger", () => {
  const show = (patch: object) =>
    m.shouldShowCombineBanner({
      smallCount: 2,
      sendFeeSompi: 10_000_000n,
      isSmallCombinable: true,
      ...patch,
    });

  test("2 small UTXOs, a send fee of 0.1 KAS, and a combine that can be built", () => {
    expect(show({})).toBe(true);
    expect(show({ sendFeeSompi: 9_999_999n })).toBe(false);
    expect(show({ smallCount: 1 })).toBe(false);
    expect(show({ isSmallCombinable: false })).toBe(false);
  });
});

test.describe("computeUtxoOverview", () => {
  const KEY =
    "b7e151628aed2a6abf7158809cf4f3c762e7160f38b4da56a784d9045190cfef";
  const addressOf = (key: string) =>
    new m.PrivateKey(key).toPublicKey().toAddress(NET).toString();
  const wallet = (amounts: readonly bigint[], extra: object = {}) => {
    const address = addressOf(KEY);
    const entries = amounts.map((amount, i) => ({
      address,
      outpoint: {
        transactionId: (i + 1).toString(16).padStart(64, "0"),
        index: 0,
      },
      amount,
      scriptPublicKey: m.payToAddressScript(address),
      blockDaaScore: 1_000n,
      isCoinbase: false,
    })) as unknown as IUtxoEntry[];
    const context = {
      accountAddresses: [address],
      networkId: NET,
      virtualDaaScore: 1_000_000n,
      inUse: [] as string[],
      ...extra,
    };
    const { rows } = m.toAccountUtxos(entries, context);
    return m.computeUtxoOverview({
      ...context,
      rows,
      entries,
      address,
      balance: 12,
      now: 5_000,
    });
  };

  test("88 equal UTXOs send below 0.1 KAS, 89 do not", async () => {
    const below = await wallet(Array(88).fill(50_000_000n));
    expect(below).toMatchObject({
      utxoCount: 88,
      totalSompi: "4400000000",
      smallCount: 88,
      sendFeeSompi: "9889000",
      isSmallCombinable: true,
      showBanner: false,
      balance: 12,
      at: 5_000,
    });
    const above = await wallet(Array(89).fill(50_000_000n));
    expect(above).toMatchObject({
      sendFeeSompi: "10376800",
      showBanner: true,
    });
  });

  test("costly sends without 2 small UTXOs: no banner", async () => {
    const overview = await wallet(Array(100).fill(500_000_000n));
    expect(overview).toMatchObject({ smallCount: 0, showBanner: false });
    expect(BigInt(overview.sendFeeSompi) > 10_000_000n).toBe(true);
  });

  test("small UTXOs that cost more than they hold: not offered", async () => {
    const overview = await wallet([
      ...Array(100).fill(500_000_000n),
      100_000n,
      100_000n,
    ]);
    expect(overview).toMatchObject({
      smallCount: 2,
      isSmallCombinable: false,
      showBanner: false,
    });
  });

  test("a balance below the fee, or none: fee 0", async () => {
    for (const amounts of [[100_000n, 100_000n], []]) {
      expect(await wallet(amounts)).toMatchObject({
        utxoCount: amounts.length,
        sendFeeSompi: "0",
        showBanner: false,
      });
    }
  });

  test("UTXOs of a combine already sent count in the total only", async () => {
    const key = `${"1".padStart(64, "0")}:0`;
    const overview = await wallet(Array(89).fill(50_000_000n), {
      inUse: [key],
    });
    expect(overview).toMatchObject({
      utxoCount: 89,
      smallCount: 88,
      showBanner: false,
    });
  });

  test("the cache is per network and address; fresh for 10 minutes at the same balance", async () => {
    const overview = await wallet([50_000_000n]);
    await m.writeUtxoOverviewCache(NET, ME, overview);
    expect(await m.readUtxoOverviewCache(NET, ME)).toEqual(overview);
    expect(await m.readUtxoOverviewCache(NET, "kaspa:other")).toBeUndefined();
    expect(await m.readUtxoOverviewCache("testnet-10", ME)).toBeUndefined();
    await m.clearUtxoOverviewCache(NET, ME);
    expect(await m.readUtxoOverviewCache(NET, ME)).toBeUndefined();

    expect(m.isOverviewFresh(overview, 12, 5_000 + 599_999)).toBe(true);
    expect(m.isOverviewFresh(overview, 12, 5_000 + 600_000)).toBe(false);
    expect(m.isOverviewFresh(overview, 11, 5_000)).toBe(false);
  });
});

/** What the node listed when it was asked at `askedAt`. */
const listing = (keys: readonly string[], askedAt: number) => ({
  keys: new Set(keys),
  askedAt,
});

/** Outpoint keys of `address`'s stored inputs that are still in flight. */
const keptOut = (networkId: string, address: string, now: number) =>
  m
    .pruneInFlight(
      (m.store.get("session:utxo-in-flight") ?? []) as InFlightEntry[],
      { now },
    )
    .filter((e) => e.networkId === networkId && e.address === address)
    .map(({ key }) => key);

test.describe("in-flight inputs", () => {
  test("added, read back, and scoped by network and address", async () => {
    await m.addInFlight(NET, ME, ["a:0", "b:0"], "submitted", 1_000);
    await m.addInFlight(NET, "kaspa:other", ["c:0"], "unconfirmed", 1_000);
    expect(keptOut(NET, ME, 1_000)).toEqual(["a:0", "b:0"]);
    expect(keptOut(NET, "kaspa:other", 1_000)).toEqual(["c:0"]);
    expect(keptOut("testnet-10", ME, 1_000)).toEqual([]);
  });

  test("two transactions recorded at once are both kept; a repeat is one entry", async () => {
    await Promise.all([
      m.addInFlight(NET, ME, ["a:0"], "submitted", 1_000),
      m.addInFlight(NET, ME, ["b:0"], "submitted", 1_000),
      m.addInFlight(NET, ME, ["a:0"], "unconfirmed", 2_000),
    ]);
    expect(keptOut(NET, ME, 2_000).sort()).toEqual(["a:0", "b:0"]);
  });

  test("dropped once the node no longer lists it", async () => {
    await m.addInFlight(NET, ME, ["a:0", "b:0"], "submitted", 1_000);
    await m.addInFlight(NET, "kaspa:other", ["c:0"], "submitted", 1_000);
    expect(
      await m.settleInFlight(NET, ME, listing(["b:0", "x:0"], 2_000), 2_000),
    ).toEqual(["b:0"]);
    expect(keptOut(NET, ME, 2_000)).toEqual(["b:0"]);
    // the list was this account's: it says nothing about another's inputs
    expect(keptOut(NET, "kaspa:other", 2_000)).toEqual(["c:0"]);
  });

  test("dropped after 10 minutes", async () => {
    await m.addInFlight(NET, ME, ["a:0"], "unconfirmed", 1_000);
    expect(keptOut(NET, ME, 600_999)).toEqual(["a:0"]);
    expect(keptOut(NET, ME, 601_000)).toEqual([]);
    expect(
      await m.settleInFlight(NET, ME, listing(["a:0"], 601_000), 601_000),
    ).toEqual([]);
    expect(m.store.get("session:utxo-in-flight")).toEqual([]);
  });

  test("a read settles only what was stored before it asked the node", async () => {
    await m.addInFlight(NET, ME, ["gone:0", "listed:0"], "submitted", 1_000);
    // the read asks at 2,000; these are sent while it waits for its answer
    await m.addInFlight(NET, ME, ["new:0"], "submitted", 2_001);
    await m.addInFlight(NET, ME, ["newListed:0"], "unconfirmed", 2_001);
    const late = listing(["listed:0", "newListed:0"], 2_000);
    // what is in flight among the UTXOs of that answer: new:0 is not one
    expect(await m.settleInFlight(NET, ME, late, 9_000)).toEqual([
      "listed:0",
      "newListed:0",
    ]);
    expect(keptOut(NET, ME, 9_000)).toEqual([
      "listed:0",
      "new:0",
      "newListed:0",
    ]);

    // a read that asked after it was stored does settle it
    await m.settleInFlight(NET, ME, listing(["listed:0"], 9_000), 9_000);
    expect(keptOut(NET, ME, 9_000)).toEqual(["listed:0"]);
  });

  test("an input newer than the read is still dropped when its time is up", async () => {
    await m.addInFlight(NET, ME, ["new:0"], "submitted", 2_001);
    await m.settleInFlight(NET, ME, listing([], 2_000), 122_001);
    expect(m.store.get("session:utxo-in-flight")).toEqual([]);
  });

  test("an accepted input is dropped after 2 minutes, an unanswered one after 10", () => {
    const sent = (state: "submitted" | "unconfirmed") => ({
      key: state,
      networkId: NET,
      address: ME,
      at: 1_000,
      state,
    });
    const both = [sent("submitted"), sent("unconfirmed")];
    const left = (age: number) =>
      m.pruneInFlight(both, { now: 1_000 + age }).map(({ key }) => key);
    expect(left(119_999)).toEqual(["submitted", "unconfirmed"]);
    expect(left(120_000)).toEqual(["unconfirmed"]);
    expect(left(599_999)).toEqual(["unconfirmed"]);
    expect(left(600_000)).toEqual([]);
  });

  test("the next expiry is the soonest of this account's inputs", async () => {
    const next = (now: number) => m.nextInFlightExpiry(NET, ME, now);
    expect(await next(1_000)).toBeUndefined();
    await m.addInFlight(NET, "kaspa:other", ["x:0"], "submitted", 500);
    expect(await next(1_000)).toBeUndefined();
    await m.addInFlight(NET, ME, ["a:0"], "unconfirmed", 1_000);
    await m.addInFlight(NET, ME, ["b:0"], "submitted", 2_000);
    expect(await next(2_000)).toBe(122_000);
    expect(await next(122_000)).toBe(601_000);
    expect(await next(601_000)).toBeUndefined();
  });

  test("the 8,000 newest accepted inputs are kept, and every unanswered one", async () => {
    const batch = (name: string, count: number) =>
      Array.from({ length: count }, (_, i) => `${name}${i}`);
    const old = batch("old", 5_000);
    await m.addInFlight(NET, ME, batch("lost", 80), "unconfirmed", 1_000);
    await m.addInFlight(NET, ME, [...old, "gone"], "submitted", 2_000);
    await m.addInFlight(
      NET,
      "kaspa:other",
      batch("b", 4_000),
      "submitted",
      3_000,
    );
    // stores this account's entries behind the other's newer ones
    await m.settleInFlight(
      NET,
      ME,
      listing([...batch("lost", 80), ...old], 3_000),
      3_000,
    );
    await m.addInFlight(NET, ME, batch("new", 80), "submitted", 4_000);

    const mine = keptOut(NET, ME, 4_000);
    const count = (name: string) =>
      mine.filter((key) => key.startsWith(name)).length;
    expect([count("lost"), count("old"), count("new")]).toEqual([
      80, 3_920, 80,
    ]);
    // of the old ones, the last sent
    expect(mine).not.toContain("old1079");
    expect(mine).toContain("old1080");
    expect(keptOut(NET, "kaspa:other", 4_000)).toHaveLength(4_000);
  });

  test("a full storage rejects with QuarantineError, and says why", async () => {
    await m.addInFlight(NET, ME, ["a:0"], "submitted", 1_000);
    const { set } = m.store;
    m.store.set = () => {
      throw new Error("Session storage quota bytes exceeded.");
    };
    const failed = await m
      .addInFlight(NET, ME, ["b:0"], "submitted", 1_000)
      .then(
        () => undefined,
        (error: unknown) => error,
      )
      .finally(() => {
        m.store.set = set;
      });
    expect(failed).toBeInstanceOf(m.QuarantineError);
    expect(String(failed)).toBe(
      "QuarantineError: Could not store the UTXOs in use: Error: Session storage quota bytes exceeded.",
    );
    // what was there before stays, and the next write goes through
    await m.addInFlight(NET, ME, ["c:0"], "submitted", 1_000);
    expect(keptOut(NET, ME, 1_000)).toEqual(["a:0", "c:0"]);
  });
});

test.describe("combine history", () => {
  const record = (txid: string, extra: object = {}) => ({
    txid,
    networkId: NET,
    address: ME,
    combinedCount: 3,
    amountSompi: "3120000000",
    feeSompi: "62000",
    at: 1,
    ...extra,
  });

  test("filtered by network and address, one record per txid", async () => {
    await Promise.all([
      m.addCombineRecord(record("t1")),
      m.addCombineRecord(record("t1", { feeSompi: "1" })),
      m.addCombineRecord(record("t2", { address: "kaspa:other" })),
      m.addCombineRecord(record("t3", { networkId: "testnet-10" })),
    ]);
    expect(await m.readCombineRecords(NET, ME)).toEqual([record("t1")]);
  });

  test("the 100 newest are kept", async () => {
    for (let i = 0; i < 103; i++) await m.addCombineRecord(record(`t${i}`));
    const ids = (await m.readCombineRecords(NET, ME)).map((r) => r.txid);
    expect(ids).toHaveLength(100);
    expect([ids[0], ids[99]]).toEqual(["t3", "t102"]);
  });
});

// The popup and a full tab: two instances of the modules on one storage.
test.describe("two documents at once", () => {
  let tab: UtxoModules;
  test.beforeAll(async () => {
    tab = await loadUtxoModules("utxo-stores-tab");
    tab.store.get = (key) => m.store.get(key);
    tab.store.set = (key, value) => {
      m.store.set(key, value);
      return tab.store;
    };
  });

  const page = globalThis as { navigator?: unknown };
  const real = Object.getOwnPropertyDescriptor(page, "navigator")!;
  const setNavigator = (value: object) =>
    Object.defineProperty(page, "navigator", { value, configurable: true });
  test.afterEach(() => {
    Object.defineProperty(page, "navigator", real);
  });

  /** Web Locks as the browser has them: one holder per name, whoever asks. */
  const stubLocks = () => {
    const log: string[] = [];
    const last = new Map<string, Promise<unknown>>();
    const request = (name: string, work: () => Promise<unknown>) => {
      const run = (last.get(name) ?? Promise.resolve()).then(async () => {
        log.push(`${name} taken`);
        return work().finally(() => log.push(`${name} released`));
      });
      last.set(
        name,
        run.catch(() => undefined),
      );
      return run;
    };
    setNavigator({ locks: { request } });
    return log;
  };
  const turns = (name: string, count: number) =>
    Array.from({ length: count }, () => [
      `${name} taken`,
      `${name} released`,
    ]).flat();

  test("in-flight inputs: additions and a settlement take turns, none is lost", async () => {
    await m.addInFlight(NET, "kaspa:other", ["x:0"], "submitted", 1_000);
    const log = stubLocks();
    await Promise.all([
      m.addInFlight(NET, ME, ["a:0"], "submitted", 1_000),
      tab.addInFlight(NET, ME, ["b:0"], "unconfirmed", 1_000),
      tab.settleInFlight(NET, "kaspa:other", listing([], 1_000), 1_000),
    ]);
    expect(log).toEqual(turns("utxo-in-flight", 3));
    expect(keptOut(NET, ME, 1_000).sort()).toEqual(["a:0", "b:0"]);
    expect(keptOut(NET, "kaspa:other", 1_000)).toEqual([]);
  });

  test("combine history: both records are kept", async () => {
    const record = (txid: string) => ({
      txid,
      networkId: NET,
      address: ME,
      combinedCount: 2,
      amountSompi: "1",
      feeSompi: "1",
      at: 1,
    });
    const log = stubLocks();
    await Promise.all([
      m.addCombineRecord(record("popup")),
      tab.addCombineRecord(record("tab")),
    ]);
    expect(log).toEqual(turns("utxo-combine-history", 2));
    expect(
      (await m.readCombineRecords(NET, ME)).map(({ txid }) => txid).sort(),
    ).toEqual(["popup", "tab"]);
  });

  test("a failed write lets the next one in, with the lock and without", async () => {
    for (const setUp of [stubLocks, () => setNavigator({})]) {
      m.store.clear();
      setUp();
      const cyclic: unknown[] = [];
      cyclic.push(cyclic);
      const [failed, kept] = await Promise.allSettled([
        // cannot be stored: the stub storage refuses it like the browser's
        m.addInFlight(NET, ME, [cyclic as never], "submitted", 1_000),
        m.addInFlight(NET, ME, ["b:0"], "submitted", 1_000),
      ]);
      expect([failed.status, kept.status]).toEqual(["rejected", "fulfilled"]);
      expect(keptOut(NET, ME, 1_000)).toEqual(["b:0"]);
    }
  });

  test("without Web Locks one document still writes one at a time", async () => {
    setNavigator({});
    await Promise.all(
      ["a:0", "b:0", "c:0"].map((key) =>
        m.addInFlight(NET, ME, [key], "submitted", 1_000),
      ),
    );
    expect(keptOut(NET, ME, 1_000).sort()).toEqual(["a:0", "b:0", "c:0"]);
  });
});

test("done banner: set, read and cleared per key", () => {
  const key = m.doneBannerKey(NET, ME)!;
  expect(m.doneBannerKey(undefined, ME)).toBeUndefined();
  m.setDoneBanner(key, { combinedCount: 48, resultCount: 1 });
  expect(m.readDoneBanner(key)).toEqual({ combinedCount: 48, resultCount: 1 });
  expect(m.readDoneBanner("mainnet:kaspa:other")).toBeUndefined();
  m.clearDoneBanner(key);
  expect(m.readDoneBanner(key)).toBeUndefined();
});

test("openUtxoPage focuses an open list, and never reuses a tab for a review", async () => {
  const calls: unknown[] = [];
  const popup = "chrome-extension://id/popup.html";
  let tabs = [{ id: 7, windowId: 2, url: `${popup}#/utxo` }];
  const page = globalThis as any;
  const before = page.browser;
  page.browser = {
    runtime: { getURL: (p: string) => `chrome-extension://id${p}` },
    tabs: {
      query: async () => tabs,
      update: async (id: number) => void calls.push(["focus tab", id]),
      create: async ({ url }: { url: string }) => void calls.push(url),
    },
    windows: { update: async (id: number) => void calls.push(["window", id]) },
  };
  try {
    await m.openUtxoPage();
    await m.openUtxoPage({ select: "small", raw: true });
    tabs = [{ id: 8, windowId: 2, url: `${popup}#/utxo?select=small&raw=1` }];
    await m.openUtxoPage();
  } finally {
    page.browser = before;
  }
  expect(calls).toEqual([
    ["focus tab", 7],
    ["window", 2],
    `${popup}#/utxo?select=small&raw=1`,
    `${popup}#/utxo`,
  ]);
});
