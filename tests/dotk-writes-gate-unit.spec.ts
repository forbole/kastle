import { expect, test } from "@playwright/test";
import {
  areDotkWritesEnabled,
  assertDotkWritesEnabled,
  DOTK_WRITES_FROZEN_MESSAGE,
  isDotkWritesFrozenError,
  setDotkWritesEnabled,
} from "@/lib/dotk/writes-gate";
import { makeTxNode } from "@/lib/dotk/node";
import { makeRegistrar } from "@/lib/dotk/registrar";

test.afterEach(() => setDotkWritesEnabled(false));

test("the gate is closed by default", () => {
  expect(areDotkWritesEnabled()).toBe(false);
  expect(() => assertDotkWritesEnabled()).toThrow(DOTK_WRITES_FROZEN_MESSAGE);
});

test("only an exact true opens the gate", () => {
  setDotkWritesEnabled(true);
  expect(areDotkWritesEnabled()).toBe(true);
  expect(() => assertDotkWritesEnabled()).not.toThrow();

  setDotkWritesEnabled("x" as never);
  expect(areDotkWritesEnabled()).toBe(false);
  expect(() => assertDotkWritesEnabled()).toThrow(DOTK_WRITES_FROZEN_MESSAGE);
});

// "kaspa:qowner" is not a valid address, so building anything first would
// throw a different error.
test("closed: makeRegistrar throws before it builds a Registrar", () => {
  expect(() =>
    makeRegistrar({
      networkId: "mainnet",
      rpcClient: {} as never,
      walletSigner: {} as never,
      address: "kaspa:qowner",
    }),
  ).toThrow(DOTK_WRITES_FROZEN_MESSAGE);
});

// A freeze while the wallet signs lands here, after every earlier check. `{}`
// is not a valid tx, so deserialising first would throw a different error.
test("closed: makeTxNode.submit rejects and never reaches the node", async () => {
  let calls = 0;
  const rpc = {
    submitTransaction: async () => {
      calls += 1;
      return { transactionId: "dd".repeat(32) };
    },
  } as never;

  await expect(
    makeTxNode(() => rpc, "mainnet").submit({} as never),
  ).rejects.toThrow(DOTK_WRITES_FROZEN_MESSAGE);
  expect(calls).toBe(0);
});

test("isDotkWritesFrozenError: true for the direct frozen error", () => {
  expect(isDotkWritesFrozenError(new Error(DOTK_WRITES_FROZEN_MESSAGE))).toBe(
    true,
  );
});

test("isDotkWritesFrozenError: true when the SDK wraps the frozen error", () => {
  const wrapped = new Error(
    "this package failed to ask the node: " + DOTK_WRITES_FROZEN_MESSAGE,
    { cause: new Error(DOTK_WRITES_FROZEN_MESSAGE) },
  );
  expect(isDotkWritesFrozenError(wrapped)).toBe(true);
});

test("isDotkWritesFrozenError: false for unrelated errors and non-errors", () => {
  expect(isDotkWritesFrozenError(new Error("orphan"))).toBe(false);
  expect(
    isDotkWritesFrozenError(new Error("wrapped", { cause: new Error("x") })),
  ).toBe(false);
  expect(isDotkWritesFrozenError(DOTK_WRITES_FROZEN_MESSAGE)).toBe(false);
  expect(isDotkWritesFrozenError(undefined)).toBe(false);
});
