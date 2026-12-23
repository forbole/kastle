import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import init, {
  PrivateKey,
  payToAddressScript,
  Transaction,
  UtxoEntryReference,
} from "@/wasm/core/kaspa";
import type { IUtxoEntry } from "@/wasm/core/kaspa";
import {
  classifyUtxoEntry,
  type CombineArgs,
  type ConsolidationError,
  dealIntoChunks,
  estimateCombine,
  outpointKey,
  ownScriptSet,
  planCombine,
  runConsolidation,
} from "@/lib/consolidate";
import { isShortfall, orderEntries, planTransfer } from "@/lib/sendFee";

const TESTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const NETWORK = "mainnet";
const VIRTUAL_DAA = 1_000_000n;

test.beforeAll(async () => {
  await init({
    module_or_path: fs.readFileSync(
      path.join(TESTS_DIR, "../assets/kaspa_bg.wasm"),
    ),
  });
});

const addressOf = (key: string) =>
  new PrivateKey(key).toPublicKey().toAddress(NETWORK).toString();
// two addresses of the account, and one that is not its own
const PRIMARY = () =>
  addressOf("b7e151628aed2a6abf7158809cf4f3c762e7160f38b4da56a784d9045190cfef");
const SECOND = () =>
  addressOf("c90fdaa22168c234c4c6628b80dc1cd129024e088a67cc74020bbea63b14e5c9");
const FOREIGN = () => addressOf("11".repeat(32));

let nextId = 1;
const entry = (
  amount: bigint,
  { address = PRIMARY(), ...extra }: Record<string, unknown> = {},
) =>
  ({
    address,
    outpoint: {
      transactionId: (nextId++).toString(16).padStart(64, "0"),
      index: 0,
    },
    amount,
    scriptPublicKey: payToAddressScript(address as string),
    blockDaaScore: 1_000n,
    isCoinbase: false,
    ...extra,
  }) as unknown as IUtxoEntry;
/** `flat` as getUtxosByAddresses answers it: the SDK's own UtxoEntryReference. */
const rpcEntry = (flat: IUtxoEntry, covenantId?: string) => {
  const input = {
    previousOutpoint: flat.outpoint,
    signatureScript: "",
    sequence: 0n,
    sigOpCount: 1,
    utxo: flat as unknown as UtxoEntryReference,
  };
  const tx = JSON.parse(
    new Transaction({
      version: 0,
      lockTime: 0n,
      inputs: [input],
      outputs: [],
      subnetworkId: "00".repeat(20),
      gas: 0n,
      payload: "",
    }).serializeToSafeJSON(),
  );
  // the SDK drops the id of a plain object, and keeps the one in its own JSON
  tx.inputs[0].utxo.covenantId = covenantId ?? null;
  const [{ utxo }] = Transaction.deserializeFromSafeJSON(
    JSON.stringify(tx),
  ).inputs;
  expect(utxo).toBeInstanceOf(UtxoEntryReference);
  return utxo as unknown as IUtxoEntry;
};
const equal = (count: number, amount = 206_040_000n) =>
  Array.from({ length: count }, () => entry(amount));
const keysOf = (entries: readonly IUtxoEntry[]) =>
  entries.map((e) => outpointKey(e.outpoint));

const argsFor = (
  entries: readonly IUtxoEntry[],
  extra: Partial<CombineArgs> = {},
): CombineArgs => ({
  entries,
  selected: keysOf(entries),
  accountAddresses: [PRIMARY(), SECOND()],
  changeAddress: PRIMARY(),
  networkId: NETWORK,
  virtualDaaScore: VIRTUAL_DAA,
  ...extra,
});
const codeOf = (work: Promise<unknown>) =>
  work.then(
    () => "no error",
    (error: ConsolidationError) => error.code,
  );

test.describe("planCombine", () => {
  test("2 selected: one transaction into one output, 274,200 sompi", async () => {
    const plan = await planCombine(argsFor(equal(2)));
    expect(plan.transactions).toHaveLength(1);
    expect(plan.transactions[0].transaction.outputs).toHaveLength(1);
    expect(plan).toMatchObject({
      inputCount: 2,
      resultCount: 1,
      addressCount: 1,
      spansOtherAddresses: false,
      dropped: 0,
      maturityUnknown: false,
      ownerAddress: PRIMARY(),
    });
    expect(String(plan.fee)).toBe("274200");
    expect(String(plan.amount)).toBe("412080000");
  });

  for (const [selected, sizes] of [
    [80, [80]],
    [81, [41, 40]],
    [200, [67, 67, 66]],
  ] as const) {
    test(`${selected} selected: transactions of ${sizes.join(", ")}`, async () => {
      const plan = await planCombine(argsFor(equal(selected)));
      expect(plan.parts.map((p) => p.inputKeys.length)).toEqual(sizes);
      expect(plan.transactions.map((t) => t.transaction.inputs.length)).toEqual(
        sizes,
      );
      expect(plan.resultCount).toBe(sizes.length);
      expect(plan.inputCount).toBe(selected);
    });
  }

  test("1,000 selected: 13 transactions, none of a single UTXO", async () => {
    const plan = await planCombine(argsFor(equal(1_000)));
    expect(plan.parts).toHaveLength(13);
    expect(
      Math.min(...plan.parts.map((p) => p.inputKeys.length)),
    ).toBeGreaterThanOrEqual(76);
  });

  for (const count of [81, 200, 1_000]) {
    test(`${count} UTXOs of mixed amounts: every n-th of the ordered ones, as filtering per chunk gave`, async () => {
      const entries = Array.from({ length: count }, (_, i) =>
        entry(200_000_000n + BigInt((i * 7_919) % count) * 1_000n),
      );
      const plan = await planCombine(argsFor(entries));
      const chunks = Math.ceil(count / 80);
      const ordered = keysOf(orderEntries(entries));
      expect(plan.parts.map((p) => p.inputKeys)).toEqual(
        Array.from({ length: chunks }, (_, chunk) =>
          ordered.filter((_, i) => i % chunks === chunk),
        ),
      );
    });
  }

  test("the split reads each UTXO once, however many chunks", () => {
    let reads = 0;
    const ordered = new Proxy(
      Array.from({ length: 1_000 }, (_, i) => i),
      {
        get: (target, key, receiver) => {
          if (typeof key === "string" && /^\d+$/.test(key)) reads++;
          return Reflect.get(target, key, receiver);
        },
      },
    );
    const chunks = dealIntoChunks(ordered, 13);
    expect(reads).toBe(1_000);
    expect(chunks.map((chunk) => chunk.length)).toEqual([
      ...Array(12).fill(77),
      76,
    ]);
    expect(chunks[12].slice(0, 2)).toEqual([12, 25]);
  });

  // A measured mainnet wallet: 11,446 × 2.0604 KAS, 2 × 4.12 and 1 × 3.00.
  test("11,449 selected: 144 transactions, about 12.9 KAS, then a 2 KAS send costs under 0.02", async () => {
    const entries = [
      ...equal(11_446),
      ...equal(2, 412_000_000n),
      ...equal(1, 300_000_000n),
    ];
    const plan = await planCombine(argsFor(entries));
    expect(plan.transactions).toHaveLength(144);
    expect(plan.inputCount).toBe(11_449);
    expect(Math.abs(Number(plan.fee) / 1e8 - 12.9)).toBeLessThan(0.2);
    const spent = plan.transactions.flatMap((tx) =>
      tx.transaction.inputs.map((i) => outpointKey(i.previousOutpoint)),
    );
    expect(spent).toHaveLength(11_449);
    expect(new Set(spent)).toEqual(new Set(keysOf(entries)));
    for (const { transaction } of plan.transactions) {
      expect(transaction.outputs.length).toBeLessThanOrEqual(2);
    }
    const send = await planTransfer({
      entries: plan.transactions.map((tx) =>
        entry(tx.aggregateInputAmount - tx.feeAmount),
      ),
      amountSompi: 200_000_000n,
      outputAddress: FOREIGN(),
      changeAddress: PRIMARY(),
      priorityFee: 0n,
      networkId: NETWORK,
    });
    if (isShortfall(send)) throw new Error(`shortfall: ${send.reason}`);
    expect(Number(send.fee)).toBeLessThan(2_000_000);
  });

  test("fewer than 2 usable: too-few-selected", async () => {
    const entries = equal(2);
    expect(await codeOf(planCombine(argsFor(equal(1))))).toBe(
      "too-few-selected",
    );
    // two ticked, one of them no longer listed
    expect(
      await codeOf(
        planCombine(argsFor([entries[0]], { selected: keysOf(entries) })),
      ),
    ).toBe("too-few-selected");
    // the same UTXO ticked twice is one UTXO
    const key = keysOf(entries)[0];
    expect(
      await codeOf(planCombine(argsFor(entries, { selected: [key, key] }))),
    ).toBe("too-few-selected");
  });

  test("only the ticked UTXOs are planned", async () => {
    const entries = equal(10);
    const selected = keysOf(entries).slice(3, 6);
    const plan = await planCombine(argsFor(entries, { selected }));
    expect(plan.parts.flatMap((p) => p.inputKeys).sort()).toEqual(
      [...selected].sort(),
    );
    expect(plan.dropped).toBe(0);
  });

  test("the chunks are striped: large UTXOs are spread, so dust never forms a chunk alone", async () => {
    // 41 larger UTXOs and 40 whose sum is below the fee of spending them
    const large = equal(41, 500_000_000n);
    const dust = equal(40, 100_000n);
    const entries = [...large, ...dust];
    const plan = await planCombine(argsFor(entries));
    expect(plan.parts.map((p) => p.inputKeys.length)).toEqual([41, 40]);
    const largeKeys = new Set(keysOf(large));
    for (const part of plan.parts) {
      const count = part.inputKeys.filter((k) => largeKeys.has(k)).length;
      expect(count).toBeGreaterThanOrEqual(20);
      expect(count).toBeLessThanOrEqual(21);
    }
    // the contiguous split this replaces would leave all the dust together
    const contiguous = orderEntries(entries).slice(41);
    expect(await codeOf(planCombine(argsFor(contiguous)))).toBe(
      "fee-exceeds-amount",
    );
  });

  test("a fee at or above the total: fee-exceeds-amount", async () => {
    const dust = argsFor(equal(2, 100_000n));
    expect(await codeOf(planCombine(dust))).toBe("fee-exceeds-amount");
    expect(await codeOf(estimateCombine(dust))).toBe("fee-exceeds-amount");
    const plan = await planCombine(argsFor(equal(2, 200_000n)));
    expect(plan.transactions).toHaveLength(1);
  });

  test("UTXOs on two of the account's addresses: one transaction to the change address", async () => {
    const plan = await planCombine(
      argsFor([
        entry(206_040_000n),
        entry(206_040_000n, { address: SECOND() }),
      ]),
    );
    expect(plan.transactions).toHaveLength(1);
    expect(plan.addressCount).toBe(2);
    expect(plan.spansOtherAddresses).toBe(true);
    const { outputs } = plan.transactions[0].transaction;
    expect(outputs.map((o) => o.scriptPublicKey.script)).toEqual([
      payToAddressScript(PRIMARY()).script,
    ]);
  });

  test("one address that is not the change address still spans", async () => {
    const plan = await planCombine(
      argsFor([
        entry(206_040_000n, { address: SECOND() }),
        entry(206_040_000n, { address: SECOND() }),
      ]),
    );
    expect(plan.addressCount).toBe(1);
    expect(plan.spansOtherAddresses).toBe(true);
  });

  test("another key's UTXO and token state are never planned", async () => {
    const own = equal(2);
    const foreign = entry(206_040_000n, { address: FOREIGN() });
    const token = entry(206_040_000n, { covenantId: "11".repeat(32) });
    const plan = await planCombine(argsFor([...own, foreign, token]));
    expect(plan.dropped).toBe(2);
    expect(plan.parts[0].inputKeys.sort()).toEqual(keysOf(own).sort());
  });

  test("token state in the node's own answer is never planned", async () => {
    const own = equal(2).map((e) => rpcEntry(e));
    const token = rpcEntry(entry(206_040_000n), "11".repeat(32));
    const plan = await planCombine(argsFor([...own, token]));
    expect(plan).toMatchObject({ inputCount: 2, dropped: 1 });
    expect(plan.parts[0].inputKeys.sort()).toEqual(keysOf(own).sort());
  });

  test("a coinbase is planned from 1,000 DAA scores deep", async () => {
    const own = equal(2);
    const at = (depth: bigint) =>
      entry(5_000_000_000n, {
        isCoinbase: true,
        blockDaaScore: VIRTUAL_DAA - depth,
      });
    const immature = await planCombine(argsFor([...own, at(999n)]));
    expect(immature).toMatchObject({ inputCount: 2, dropped: 1 });
    const mature = await planCombine(argsFor([...own, at(1_000n)]));
    expect(mature).toMatchObject({ inputCount: 3, dropped: 0 });
  });

  test("the DAA score is read once, and only when it is not given", async () => {
    let reads = 0;
    const rpcClient = {
      getBlockDagInfo: async () => (
        reads++, { virtualDaaScore: VIRTUAL_DAA } as never
      ),
    };
    const young = entry(206_040_000n, { blockDaaScore: VIRTUAL_DAA - 5n });
    await planCombine(argsFor(equal(2), { rpcClient }));
    expect(reads).toBe(0);
    const plan = await planCombine(
      argsFor([...equal(2), young], { rpcClient, virtualDaaScore: undefined }),
    );
    expect(reads).toBe(1);
    expect(plan).toMatchObject({ dropped: 1, maturityUnknown: false });
  });

  test("an unknown DAA score: planned, flagged maturityUnknown", async () => {
    const coinbase = entry(5_000_000_000n, { isCoinbase: true });
    const plan = await planCombine(
      argsFor([...equal(1), coinbase], {
        virtualDaaScore: undefined,
        rpcClient: { getBlockDagInfo: () => Promise.reject(new Error("down")) },
      }),
    );
    expect(plan).toMatchObject({ inputCount: 2, maturityUnknown: true });
  });

  test("UTXOs of a combine already sent are left out", async () => {
    const entries = equal(3);
    const plan = await planCombine(
      argsFor(entries, { inUse: [keysOf(entries)[1]] }),
    );
    expect(plan).toMatchObject({ inputCount: 2, dropped: 1 });
    expect(plan.parts[0].inputKeys).not.toContain(keysOf(entries)[1]);
  });

  test("parts carry the transactions' ids and cover the selection exactly once", async () => {
    const entries = equal(200);
    const plan = await planCombine(argsFor(entries));
    expect(plan.parts.map((p) => p.id)).toEqual(
      plan.transactions.map((t) => t.id),
    );
    plan.parts.forEach((part, i) => {
      expect([...part.inputKeys].sort()).toEqual(
        plan.transactions[i].transaction.inputs
          .map((input) => outpointKey(input.previousOutpoint))
          .sort(),
      );
      expect(String(part.fee)).toBe(String(plan.transactions[i].feeAmount));
      expect(String(part.mass)).toBe(String(plan.transactions[i].mass));
    });
    expect(plan.parts.flatMap((p) => p.inputKeys).sort()).toEqual(
      keysOf(entries).sort(),
    );
    const total = (pick: (p: (typeof plan.parts)[number]) => bigint) =>
      String(plan.parts.reduce((sum, p) => sum + pick(p), 0n));
    expect(total((p) => p.fee)).toBe(String(plan.fee));
    expect(total((p) => p.amount)).toBe(String(plan.amount));
  });
});

test.describe("estimateCombine", () => {
  for (const count of [2, 81, 200]) {
    test(`agrees with planCombine for ${count} UTXOs`, async () => {
      const args = argsFor(equal(count));
      const estimate = await estimateCombine(args);
      const plan = await planCombine(args);
      const read = (from: object) =>
        Object.keys(estimate).map((k) => [
          k,
          String((from as Record<string, unknown>)[k]),
        ]);
      expect(read(plan)).toEqual(read(estimate));
      expect(Object.keys(estimate)).toHaveLength(8);
    });
  }
});

test.describe("classifyUtxoEntry", () => {
  const classify = (
    e: IUtxoEntry,
    extra: Partial<Parameters<typeof classifyUtxoEntry>[1]> = {},
  ) =>
    classifyUtxoEntry(e, {
      ownScripts: ownScriptSet([PRIMARY(), SECOND()]),
      networkId: NETWORK,
      virtualDaaScore: VIRTUAL_DAA,
      ...extra,
    });
  const deep = (depth: bigint, extra = {}) =>
    entry(1n, { blockDaaScore: VIRTUAL_DAA - depth, ...extra });

  test("a received UTXO is pending until it is 100 DAA scores deep", () => {
    expect(classify(deep(99n))).toBe("pending");
    expect(classify(deep(100n))).toBe("available");
  });

  test("a coinbase is maturing until it is 1,000 deep, never pending", () => {
    expect(classify(deep(5n, { isCoinbase: true }))).toBe("maturing");
    expect(classify(deep(999n, { isCoinbase: true }))).toBe("maturing");
    expect(classify(deep(1_000n, { isCoinbase: true }))).toBe("available");
  });

  test("in use wins over pending; unsupported wins over in use", () => {
    const young = deep(5n);
    expect(classify(young, { inUse: new Set(keysOf([young])) })).toBe("inUse");
    const token = deep(5n, { covenantId: "11".repeat(32) });
    expect(classify(token, { inUse: new Set(keysOf([token])) })).toBe(
      "unsupported",
    );
  });

  test("an RPC entry's covenant id is read from its inner entry", () => {
    const token = rpcEntry(deep(100n), "11".repeat(32));
    // the shape this is about: nothing on the reference itself
    expect(token).not.toHaveProperty("covenantId");
    expect(classify(token)).toBe("unsupported");
    expect(classify(rpcEntry(deep(100n)))).toBe("available");
    expect(classify(rpcEntry(deep(99n)))).toBe("pending");
  });

  test("without a DAA score neither maturing nor pending is told", () => {
    const none = { virtualDaaScore: undefined };
    expect(classify(deep(5n), none)).toBe("available");
    expect(classify(deep(5n, { isCoinbase: true }), none)).toBe("available");
  });

  test("another key's script is unsupported; the match ignores hex case", () => {
    expect(classify(entry(1n, { address: FOREIGN() }))).toBe("unsupported");
    const { script } = payToAddressScript(SECOND());
    expect(
      classify(
        entry(1n, {
          scriptPublicKey: { version: 0, script: script.toUpperCase() },
        }),
      ),
    ).toBe("available");
  });
});

test("runConsolidation hands back the ids planCombine gave its parts", async () => {
  const plan = await planCombine(argsFor(equal(200)));
  let sent = 0;
  const ends: string[][] = [];
  const result = await runConsolidation(
    plan.transactions,
    {
      getAddress: async () => PRIMARY(),
      // signAndSubmitBatch refuses inputs without a signature script
      signTx: async (tx) => {
        tx.inputs = tx.inputs.map((input) => {
          input.signatureScript = "00";
          return input;
        });
        return tx;
      },
    },
    {
      // the node answers with the id of what it was sent; the third submit is lost
      submitTransaction: async ({ transaction }: any) => {
        if (++sent === 3) throw new Error("WebSocket disconnected");
        return { transactionId: transaction.id };
      },
    } as any,
    {
      ownerAddress: plan.ownerAddress,
      onTransaction: (p) =>
        ends.push([...p.transactionIds, ...p.unconfirmedTransactionIds]),
    },
  );
  const ids = plan.parts.map((p) => p.id);
  expect(result.transactionIds).toEqual(ids.slice(0, 2));
  expect(result.unconfirmedTransactionIds).toEqual([ids[2]]);
  expect(ends).toEqual([ids.slice(0, 1), ids.slice(0, 2), ids]);
});
