import { expect, test } from "@playwright/test";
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
  // A watch that fails still counts as settled.
  void removals
    .watch("wallet-3", () => Promise.reject(new Error("refused")))
    .catch(() => undefined);
  expect(await removals.begin("wallet-3", 5_000)).toBe(true);
});
