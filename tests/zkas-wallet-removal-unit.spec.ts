import { expect, test } from "@playwright/test";
import { ZKasDaemonHttpError } from "@/lib/zkas/client";
import { ZKasWalletRemovals } from "@/lib/zkas/wallet-removal";

test("removal waits for a watch in flight, and refuses every later one", async () => {
  const removals = new ZKasWalletRemovals();
  let answer = () => {};
  const inFlight = removals.watch(
    "wallet-1",
    () =>
      new Promise<void>((resolve) => {
        answer = resolve;
      }),
  );
  let drained: boolean | undefined;
  const removal = removals.begin("wallet-1", 5_000).then((value) => {
    drained = value;
  });
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(drained).toBeUndefined();
  let sent = false;
  expect(() =>
    removals.watch("wallet-1", async () => {
      sent = true;
    }),
  ).toThrow(/being removed/);
  expect(sent).toBe(false);
  answer();
  await inFlight;
  await removal;
  expect(drained).toBe(true);
  // Another wallet registers as before.
  await expect(removals.watch("wallet-2", async () => "ok")).resolves.toBe(
    "ok",
  );
});

test("a watch that never answers holds removal only until the deadline", async () => {
  const removals = new ZKasWalletRemovals();
  void removals.watch("wallet-1", () => new Promise<never>(() => {}));
  const started = Date.now();
  expect(await removals.begin("wallet-1", 100)).toBe(false);
  expect(Date.now() - started).toBeGreaterThanOrEqual(90);
  expect(Date.now() - started).toBeLessThan(2_000);
});

test("only a watch the daemon answered counts as drained", async () => {
  const cases: [string, unknown, boolean][] = [
    ["answered 2xx", undefined, true],
    ["daemon HTTP 409", new ZKasDaemonHttpError(409), true],
    ["daemon HTTP 429", new ZKasDaemonHttpError(429, 7), true],
    [
      "daemon status relayed as a plain Error",
      Object.assign(new Error("ZKas daemon returned HTTP 404"), {
        status: 404,
      }),
      true,
    ],
    // The request may still be landing on the daemon.
    ["network error", new TypeError("Failed to fetch"), false],
    ["client timeout", new Error("ZKas daemon operation expired"), false],
    ["aborted", new DOMException("aborted", "AbortError"), false],
  ];
  for (const [label, cause, drained] of cases) {
    const removals = new ZKasWalletRemovals();
    void removals
      .watch("wallet-1", () =>
        cause === undefined ? Promise.resolve() : Promise.reject(cause),
      )
      .catch(() => undefined);
    expect(await removals.begin("wallet-1", 5_000), label).toBe(drained);
  }
  // One unanswered watch among answered ones still means not drained.
  const removals = new ZKasWalletRemovals();
  void removals.watch("wallet-1", async () => "ok");
  void removals
    .watch("wallet-1", () => Promise.reject(new TypeError("Failed to fetch")))
    .catch(() => undefined);
  expect(await removals.begin("wallet-1", 5_000)).toBe(false);
});
