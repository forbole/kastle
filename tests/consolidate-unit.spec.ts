import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import init, {
  Mnemonic,
  PrivateKey,
  payToAddressScript,
} from "@/wasm/core/kaspa";
import type { IUtxoEntry, Transaction } from "@/wasm/core/kaspa";
import {
  ConsolidationError,
  loadLiveEntries,
  outpointKey,
  planCombine,
  readUtxoEntries,
  runConsolidation,
  SignerMismatchError,
  SignerUnavailableError,
} from "@/lib/consolidate";
import {
  HotWalletAccount,
  LegacyHotWalletAccount,
} from "@/lib/wallet/account/hot-wallet-account";
import { HotWalletPrivateKey } from "@/lib/wallet/account/hot-wallet-private-key";
import { UnsignedInputsError } from "@/lib/wallet/transaction-batch";

const TESTS_DIR = path.dirname(fileURLToPath(import.meta.url));

const KEY_A =
  "b7e151628aed2a6abf7158809cf4f3c762e7160f38b4da56a784d9045190cfef";
const KEY_B =
  "c90fdaa22168c234c4c6628b80dc1cd129024e088a67cc74020bbea63b14e5c9";

const senderAddress = () =>
  new PrivateKey(KEY_A).toPublicKey().toAddress("mainnet");
// The signer must own the address the round was planned for. Real keys: the
// account classes the background derives from (legacy: m/44'/111111'/i'/0/0,
// standard: m/44'/111111'/0'/0/i).
test.describe("runConsolidation signer ownership", () => {
  const MNEMONIC =
    "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
  let seed: string;

  type Account = {
    getPublicKey(): { toAddress(network: string): { toString(): string } };
    signTx(tx: Transaction): Promise<Transaction>;
  };
  const addressOf = (account: Account) =>
    account.getPublicKey().toAddress("mainnet").toString();

  test.beforeAll(async () => {
    await init({
      module_or_path: fs.readFileSync(
        path.join(TESTS_DIR, "../assets/kaspa_bg.wasm"),
      ),
    });
    seed = new Mnemonic(MNEMONIC).toSeed();
  });

  // Four plain entries on `address`, planned two per transaction: two
  // transactions, every input locked to `address`.
  const planFor = async (address: string) => {
    const entries = Array.from({ length: 4 }, (_, i) => ({
      address,
      outpoint: {
        transactionId: (i + 1).toString(16).padStart(64, "0"),
        index: 0,
      },
      amount: 206_040_000n,
      scriptPublicKey: payToAddressScript(address),
      blockDaaScore: 1_000n,
      isCoinbase: false,
    })) as unknown as IUtxoEntry[];
    const plan = await planCombine({
      entries,
      selected: entries.map((e) => outpointKey(e.outpoint)),
      accountAddresses: [address],
      changeAddress: address,
      networkId: "mainnet",
      inputsPerTransaction: 2,
    });
    expect(plan.transactions).toHaveLength(2);
    expect(plan.ownerAddress).toBe(address);
    return plan;
  };

  // The account as the popup's signer hook exposes it: getAddress from the
  // account's public key, signTx the account's own, both counted.
  const counted = (account: Account) => {
    const calls = { getAddress: 0, signTx: 0, submit: 0 };
    const signer = {
      getAddress: async () => (calls.getAddress++, addressOf(account)),
      signTx: async (tx: Transaction) => (calls.signTx++, account.signTx(tx)),
    };
    const rpc = {
      submitTransaction: async () => (
        calls.submit++, { transactionId: "00".repeat(32) } as never
      ),
    };
    return { calls, signer, rpc };
  };

  test("account 0: legacy and standard derive the same key, so the round signs", async () => {
    const legacy = new LegacyHotWalletAccount(seed, 0);
    const standard = new HotWalletAccount(seed, 0);
    expect(addressOf(standard)).toBe(addressOf(legacy));
    // planned in legacy mode, signed after a toggle to standard
    const plan = await planFor(addressOf(legacy));
    const { calls, signer, rpc } = counted(standard);
    const result = await runConsolidation(plan.transactions, signer, rpc, {
      ownerAddress: plan.ownerAddress,
    });
    expect(result.submitted).toBe(2);
    expect(calls.signTx).toBe(2);
    expect(calls.submit).toBe(2);
  });

  test("account 1: a legacy plan with a standard signer is refused before signing", async () => {
    const legacy = new LegacyHotWalletAccount(seed, 1);
    const standard = new HotWalletAccount(seed, 1);
    expect(addressOf(standard)).not.toBe(addressOf(legacy));
    const plan = await planFor(addressOf(legacy));
    const { calls, signer, rpc } = counted(standard);
    await expect(
      runConsolidation(plan.transactions, signer, rpc, {
        ownerAddress: plan.ownerAddress,
      }),
    ).rejects.toBeInstanceOf(SignerMismatchError);
    expect(calls.getAddress).toBe(1);
    expect(calls.signTx).toBe(0);
    expect(calls.submit).toBe(0);
  });

  test("account 1: a standard plan with a legacy signer is refused before signing", async () => {
    const legacy = new LegacyHotWalletAccount(seed, 1);
    const standard = new HotWalletAccount(seed, 1);
    const plan = await planFor(addressOf(standard));
    const { calls, signer, rpc } = counted(legacy);
    await expect(
      runConsolidation(plan.transactions, signer, rpc, {
        ownerAddress: plan.ownerAddress,
      }),
    ).rejects.toThrow(SignerMismatchError);
    expect(calls.signTx).toBe(0);
    expect(calls.submit).toBe(0);
  });

  test("key A's plan with key B's signer is refused before signing", async () => {
    const a = new HotWalletPrivateKey(new PrivateKey(KEY_A));
    const b = new HotWalletPrivateKey(new PrivateKey(KEY_B));
    const plan = await planFor(addressOf(a));
    const { calls, signer, rpc } = counted(b);
    const run = runConsolidation(plan.transactions, signer, rpc, {
      ownerAddress: plan.ownerAddress,
    });
    await expect(run).rejects.toBeInstanceOf(SignerMismatchError);
    await expect(run).rejects.toThrow("does not match");
    expect(calls.signTx).toBe(0);
    expect(calls.submit).toBe(0);
  });

  test("key A's plan with key A's signer runs", async () => {
    const a = new HotWalletPrivateKey(new PrivateKey(KEY_A));
    const plan = await planFor(addressOf(a));
    const { calls, signer, rpc } = counted(a);
    const result = await runConsolidation(plan.transactions, signer, rpc, {
      ownerAddress: plan.ownerAddress,
    });
    expect(result.submitted).toBe(2);
    expect(calls.signTx).toBe(2);
  });

  test("a getAddress rejection is its own error, never a pass", async () => {
    const a = new HotWalletPrivateKey(new PrivateKey(KEY_A));
    const plan = await planFor(addressOf(a));
    const { calls, signer, rpc } = counted(a);
    const run = runConsolidation(
      plan.transactions,
      {
        ...signer,
        getAddress: async () => Promise.reject(new Error("keyring locked")),
      },
      rpc,
      { ownerAddress: plan.ownerAddress },
    );
    await expect(run).rejects.toBeInstanceOf(SignerUnavailableError);
    await expect(run).rejects.not.toBeInstanceOf(SignerMismatchError);
    await expect(run).rejects.not.toBeInstanceOf(ConsolidationError);
    expect(calls.signTx).toBe(0);
    expect(calls.submit).toBe(0);
  });

  test("an unsigned input stops the round as a signing failure, not a rejection", async () => {
    let submits = 0;
    const pending = {
      transaction: { inputs: [] },
      feeAmount: 1n,
    } as never;
    const signer = {
      signTx: async () =>
        ({
          inputs: [{ signatureScript: "aa" }, { signatureScript: "" }],
        }) as never,
    };
    const rpc = {
      submitTransaction: async () => {
        submits++;
        return { transactionId: "00".repeat(32) } as never;
      },
    };
    const run = runConsolidation(
      [pending, pending],
      { ...signer, getAddress: () => senderAddress().toString() },
      rpc,
      { ownerAddress: senderAddress().toString() },
    );
    await expect(run).rejects.toBeInstanceOf(UnsignedInputsError);
    await expect(run).rejects.toThrow(
      "1 of 2 inputs are unsigned; this transaction was not submitted.",
    );
    expect(submits).toBe(0);
  });

  test("the error classes are distinct and named", () => {
    const mismatch = new SignerMismatchError();
    const unavailable = new SignerUnavailableError(new Error("x"));
    expect(mismatch.name).toBe("SignerMismatchError");
    expect(unavailable.name).toBe("SignerUnavailableError");
    expect(mismatch).not.toBeInstanceOf(ConsolidationError);
    expect(unavailable).not.toBeInstanceOf(ConsolidationError);
    expect(mismatch).not.toBeInstanceOf(SignerUnavailableError);
    expect(mismatch.message).not.toMatch(/kaspa:/);
  });
});

// The read that feeds planning: SWR's bound mutate, then, only when it gave no
// answer, one direct node read. No WASM: entries are plain records here.
test.describe("readUtxoEntries", () => {
  const listed = (ids: number[]) =>
    ids.map((id) => ({
      outpoint: { transactionId: id.toString(16).padStart(64, "0"), index: 0 },
    })) as unknown as IUtxoEntry[];
  const counted = <T>(answer: () => Promise<T>) => {
    const fn = Object.assign(
      async () => {
        fn.calls++;
        return answer();
      },
      { calls: 0 },
    );
    return fn;
  };
  const caught = (promise: Promise<unknown>) =>
    promise.then(
      () => undefined,
      (e: unknown) => e,
    );

  test("the revalidation's entries are the answer: no direct read", async () => {
    const direct = counted(async () => listed([9]));
    const read = await readUtxoEntries(async () => listed([1, 2]), direct);
    expect(read.length).toBe(2);
    expect(direct.calls).toBe(0);
  });

  test("an empty array is the node's answer, not a failed read", async () => {
    const direct = counted(async () => listed([9]));
    expect(await readUtxoEntries(async () => [], direct)).toEqual([]);
    expect(direct.calls).toBe(0);
  });

  test("no answer from the revalidation: one direct read, and its entries count", async () => {
    const direct = counted(async () => listed([7, 8, 9]));
    const read = await readUtxoEntries(async () => undefined, direct);
    expect(read.length).toBe(3);
    expect(direct.calls).toBe(1);
  });

  test("no answer, and the direct read lists an empty array: that is the answer", async () => {
    const direct = counted(async () => [] as IUtxoEntry[]);
    expect(await readUtxoEntries(async () => undefined, direct)).toEqual([]);
    expect(direct.calls).toBe(1);
  });

  test("no answer, and the direct read rejects: utxo-query-failed carrying the node's error", async () => {
    const nodeError = new Error("request timed out");
    const direct = counted(async () => {
      throw nodeError;
    });
    const error = await caught(readUtxoEntries(async () => undefined, direct));
    expect(error).toBeInstanceOf(ConsolidationError);
    expect((error as ConsolidationError).code).toBe("utxo-query-failed");
    expect((error as Error).message).toContain("could not read");
    expect((error as Error).cause).toBe(nodeError);
    expect(direct.calls).toBe(1);
  });

  test("no answer from either read: utxo-query-failed, never no-entries", async () => {
    const direct = counted(async () => undefined);
    const error = await caught(readUtxoEntries(async () => undefined, direct));
    expect((error as ConsolidationError).code).toBe("utxo-query-failed");
    expect((error as Error).cause).toBeUndefined();
    expect(direct.calls).toBe(1);
  });

  test("a rejected revalidation propagates as it is, without a direct read", async () => {
    const direct = counted(async () => listed([9]));
    const error = await caught(
      readUtxoEntries(async () => {
        throw new Error("node went away");
      }, direct),
    );
    expect((error as Error).message).toBe("node went away");
    expect(direct.calls).toBe(0);
  });

  test("loadLiveEntries drops the outpoints a previous round spent", async () => {
    const live = await loadLiveEntries(
      async () => listed([1, 2, 3]),
      [`${(2).toString(16).padStart(64, "0")}:0`],
    );
    expect(live.map((e) => e.outpoint.transactionId.slice(-1))).toEqual([
      "1",
      "3",
    ]);
  });
});
