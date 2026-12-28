import { expect, test } from "@playwright/test";
import { Keyring } from "@/lib/keyring-manager";
import { attachZKasSeed } from "@/lib/zkas/selection";
import type { WalletSecret } from "@/types/WalletSecret";

test("a saved history-grant mutation synchronously closes private receive subscribers", async () => {
  const keyring = await createTestKeyring();
  let closed = 0;
  const unsubscribe = keyring.subscribeKeyMutation("zkasHistoryGrants", () => {
    closed++;
  });
  await keyring.setValue("zkasHistoryGrants", { version: 1, records: [] });
  expect(closed).toBe(1);
  await keyring.removeValue("zkasHistoryGrants");
  expect(closed).toBe(2);
  unsubscribe();
  await keyring.setValue("zkasHistoryGrants", { version: 1, records: [] });
  expect(closed).toBe(2);
});

test("concurrent ZKas imports attach only the first seed", async () => {
  const keyring = await createTestKeyring();
  const selection = {
    walletId: "wallet-1",
    accountIndex: 0,
    network: "mainnet" as const,
  };
  await keyring.setValue<WalletSecret[]>("wallets", [
    { id: "wallet-1", type: "privateKey", value: "02".repeat(32) },
  ]);

  const imports = await Promise.allSettled(
    ["01", "03"].map((byte) =>
      keyring.updateValue<WalletSecret[]>("wallets", (wallets) =>
        attachZKasSeed(wallets ?? [], selection, byte.repeat(32)),
      ),
    ),
  );

  expect(imports[0].status).toBe("fulfilled");
  expect(imports[1].status).toBe("rejected");
  expect(
    (await keyring.getValue<WalletSecret[]>("wallets"))?.[0].zkasSeedHex,
  ).toBe("01".repeat(32));
});

test("concurrent wallet addition and ZKas import preserve both changes", async () => {
  const keyring = await createTestKeyring();
  const selection = {
    walletId: "wallet-1",
    accountIndex: 0,
    network: "mainnet" as const,
  };
  await keyring.setValue<WalletSecret[]>("wallets", [
    { id: "wallet-1", type: "privateKey", value: "02".repeat(32) },
  ]);

  await Promise.all([
    keyring.updateValue<WalletSecret[]>("wallets", (wallets) =>
      attachZKasSeed(wallets ?? [], selection, "01".repeat(32)),
    ),
    keyring.updateValue<WalletSecret[]>("wallets", (wallets) => [
      ...(wallets ?? []),
      { id: "wallet-2", type: "privateKey", value: "04".repeat(32) },
    ]),
  ]);

  const wallets = await keyring.getValue<WalletSecret[]>("wallets");
  expect(wallets?.map(({ id }) => id)).toEqual(["wallet-1", "wallet-2"]);
  expect(wallets?.[0].zkasSeedHex).toBe("01".repeat(32));
});

test("private wallet handles invalidate when lock is requested behind a queued mutation", async () => {
  const keyring = await createTestKeyring();
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  const invalidations: string[] = [];
  keyring.subscribePrivateWalletInvalidation((reason) =>
    invalidations.push(reason),
  );
  const mutating = keyring.updateValue<WalletSecret[]>("wallets", async () => {
    await blocked;
    return [];
  });
  await new Promise<void>((resolve) => setImmediate(resolve));
  const locking = keyring.lock();
  expect(invalidations).toContain("lock");
  release();
  await Promise.all([mutating, locking]);
});

test("private wallet handles invalidate at the start of wallet-secret replacement", async () => {
  const keyring = await createTestKeyring();
  const invalidations: string[] = [];
  const unsubscribe = keyring.subscribePrivateWalletInvalidation((reason) =>
    invalidations.push(reason),
  );
  await keyring.setValue<WalletSecret[]>("wallets", []);
  expect(invalidations).toContain("wallets");
  unsubscribe();
  const previous = invalidations.length;
  await keyring.setValue<WalletSecret[]>("wallets", []);
  expect(invalidations).toHaveLength(previous);
});

test("queued private work blocks new sessions until every operation settles", async () => {
  const keyring = await createTestKeyring();
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  const unrelated = keyring.updateValue("zkasDaemonBearers", async () => {
    await blocked;
    return [];
  });
  await new Promise<void>((resolve) => setImmediate(resolve));
  const walletWrite = keyring.setValue("wallets", []);
  const locking = keyring.lock();
  expect(keyring.isPrivateWalletWorkPending()).toBe(true);
  release();
  await Promise.allSettled([unrelated, walletWrite, locking]);
  expect(keyring.isPrivateWalletWorkPending()).toBe(false);
});

test("a failed clear keeps private admission blocked until every started deletion finishes", async () => {
  const keyring = await createTestKeyring();
  await keyring.setValue("wallets", []);
  const backing = (
    globalThis as unknown as {
      storage: { removeItem(key: string): Promise<void> };
    }
  ).storage;
  const originalRemove = backing.removeItem;
  let entered!: () => void;
  let release!: () => void;
  const reached = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  let walletDeletionSettled = false;
  backing.removeItem = async (key: string) => {
    if (key.endsWith(":wallets")) {
      entered();
      await blocked;
      await originalRemove(key);
      walletDeletionSettled = true;
      return;
    }
    if (key.endsWith(":salt")) throw new Error("storage failure");
    await originalRemove(key);
  };
  const clearing = keyring.clear().then(
    () => "fulfilled",
    () => "rejected",
  );
  try {
    await reached;
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(keyring.isPrivateWalletWorkPending()).toBe(true);
    expect(walletDeletionSettled).toBe(false);
  } finally {
    release();
    expect(await clearing).toBe("rejected");
    backing.removeItem = originalRemove;
  }
  expect(walletDeletionSettled).toBe(true);
  expect(keyring.isPrivateWalletWorkPending()).toBe(false);
});

async function createTestKeyring(): Promise<Keyring> {
  installTestStorage();
  const keyring = new Keyring(`test-${crypto.randomUUID()}`);
  (keyring as unknown as { masterKey: CryptoKey }).masterKey =
    await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
      "encrypt",
      "decrypt",
    ]);
  return keyring;
}

function installTestStorage(): Map<string, unknown> {
  const values = new Map<string, unknown>();
  Object.assign(globalThis, {
    storage: {
      getItem: async (key: string) => values.get(key) ?? null,
      setItem: async (key: string, value: unknown) => {
        await new Promise((resolve) => setTimeout(resolve, 1));
        values.set(key, value);
      },
      removeItem: async (key: string) => {
        values.delete(key);
      },
    },
  });
  return values;
}
