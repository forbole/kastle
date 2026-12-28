import { expect, test } from "@playwright/test";
import {
  areDotkWritesEnabled,
  assertDotkWritesEnabled,
  DOTK_WRITES_FROZEN_MESSAGE,
  setDotkWritesEnabled,
} from "@/lib/dotk/writes-gate";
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
