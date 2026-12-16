import { expect, test } from "@playwright/test";
import type { WalletSettings } from "@/contexts/WalletManagerContext";
import {
  ACCOUNTS_CHANGED_ERROR,
  appendAccountIn,
  applySelectedAccounts,
  markBackedIn,
  renameAccountIn,
  renameWalletIn,
  selectAccountIn,
  setLegacyIn,
} from "@/lib/wallet-settings-updates";

// The wallet-settings updaters run on the value read under the lock. They
// must not mutate it (it may be the store's own object), and running one
// twice must store the same thing as running it once.

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

const base = (): WalletSettings => ({
  selectedWalletId: "w1",
  selectedAccountIndex: 0,
  lastRecoveryPhraseNumber: 1,
  lastPrivateKeyNumber: 0,
  version: 1,
  wallets: [
    {
      id: "w1",
      type: "mnemonic",
      name: "Wallet 1",
      backed: false,
      accounts: [
        {
          index: 0,
          name: "Account 0",
          address: "kaspa:a0",
          publicKeys: ["pk0"],
          evmPublicKey: "0xevm0",
        },
      ],
    },
    {
      id: "w2",
      type: "privateKey",
      name: "Wallet 2",
      backed: true,
      accounts: [{ index: 0, name: "Account 0", address: "kaspa:b0" }],
    },
  ],
});

// As in the popup, where ManageAccounts derives the form's address the same way.
const deriveAddress = (keys: string[]) => `kaspa:a${keys[0].slice(2)}`;
const select = {
  walletId: "w1",
  accounts: {
    "0": {
      address: "kaspa:a0",
      publicKeys: ["pk0"],
      evmPublicKey: "0xevm0" as const,
      active: true,
    },
    "1": {
      address: "kaspa:a1",
      publicKeys: ["pk1"],
      evmPublicKey: "0xevm1" as const,
      active: true,
    },
  },
  isLegacyWalletEnabled: false,
  deriveAddress,
};

const updaters: [string, (prev: WalletSettings) => WalletSettings][] = [
  ["applySelectedAccounts", (p) => applySelectedAccounts(p, select)],
  ["setLegacyIn", (p) => setLegacyIn(p, "w1", true)],
  ["renameWalletIn", (p) => renameWalletIn(p, "w1", "Main")],
  ["markBackedIn", (p) => markBackedIn(p, "w1")],
  ["selectAccountIn", (p) => selectAccountIn(p, "w2", 0)],
  ["renameAccountIn", (p) => renameAccountIn(p, "w1", 0, "Savings")],
];

for (const [name, run] of updaters) {
  test(`${name} leaves a frozen input untouched and is idempotent`, () => {
    const input = deepFreeze(base());
    const once = run(input);
    expect(input).toEqual(base());
    expect(once).not.toBe(input);
    expect(run(deepFreeze(structuredClone(once)))).toEqual(once);
    // The other wallet is carried over as is.
    if (name !== "selectAccountIn")
      expect(once.wallets[1]).toBe(input.wallets[1]);
  });

  test(`${name} refuses a wallet that is gone`, () => {
    const gone = deepFreeze({
      ...base(),
      wallets: base().wallets.filter((w) => w.id !== "w1"),
    });
    if (name === "renameWalletIn") expect(run(gone)).toBe(gone);
    else if (name === "selectAccountIn")
      expect(() => selectAccountIn(gone, "w1", 0)).toThrow("Wallet not found");
    else if (name === "renameAccountIn")
      expect(() => run(gone)).toThrow("Account not found");
    else expect(() => run(gone)).toThrow("Wallet not found");
  });
}

test("applySelectedAccounts adds new accounts with their EVM key and the legacy flag", () => {
  const next = applySelectedAccounts(deepFreeze(base()), select);
  expect(next.wallets[0].accounts).toEqual([
    {
      index: 0,
      name: "Account 0",
      address: "kaspa:a0",
      publicKeys: ["pk0"],
      evmPublicKey: "0xevm0",
    },
    {
      index: 1,
      name: "Account 1",
      address: "kaspa:a1",
      publicKeys: ["pk1"],
      evmPublicKey: "0xevm1",
    },
  ]);
  expect(next.wallets[0].isLegacyWalletEnabled).toBe(false);
  // Without the flag, the stored one stays.
  const keep = applySelectedAccounts(
    deepFreeze({
      ...base(),
      wallets: [{ ...base().wallets[0], isLegacyWalletEnabled: true }],
    }),
    { ...select, isLegacyWalletEnabled: undefined },
  );
  expect(keep.wallets[0].isLegacyWalletEnabled).toBe(true);
});

test("applySelectedAccounts moves the selection off a removed account", () => {
  const next = applySelectedAccounts(
    deepFreeze({ ...base(), selectedAccountIndex: 0 }),
    { ...select, accounts: { "1": select.accounts["1"] } },
  );
  expect(next.wallets[0].accounts.map((a) => a.index)).toEqual([1]);
  expect(next.selectedAccountIndex).toBe(1);
  expect(() =>
    applySelectedAccounts(deepFreeze(base()), { ...select, accounts: {} }),
  ).toThrow("Oops! Please select at least one account to proceed.");
});

test("appendAccountIn adds the next account and refuses a moved index", () => {
  const account = { index: 1, name: "Account 1", address: "kaspa:a1" };
  const next = appendAccountIn(deepFreeze(base()), "w1", account, true);
  expect(next.wallets[0].accounts.map((a) => a.index)).toEqual([0, 1]);
  expect(next.selectedAccountIndex).toBe(1);
  expect(
    appendAccountIn(deepFreeze(base()), "w1", account, false)
      .selectedAccountIndex,
  ).toBe(0);
  // Another window added account 1 first: these keys are no longer next.
  expect(() => appendAccountIn(deepFreeze(next), "w1", account, false)).toThrow(
    ACCOUNTS_CHANGED_ERROR,
  );
});
