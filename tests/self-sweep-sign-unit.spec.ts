import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import init, {
  Mnemonic,
  payToAddressScript,
  PublicKey,
} from "@/wasm/core/kaspa";
import type { IUtxoEntry, Transaction } from "@/wasm/core/kaspa";
import { outpointKey, planCombine } from "@/lib/consolidate";
import type { KaspaSignTransactionRequest } from "@/lib/service/handlers/kaspa/kaspa-sign-transaction";
import {
  HotWalletAccount,
  LegacyHotWalletAccount,
} from "@/lib/wallet/account/hot-wallet-account";
import { loadBundle } from "./utxo-modules";

// Real keys and real signatures: signSelfSweep signs with every key of the
// account that owns an input, and only a transaction the account sends itself.

const TESTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const NETWORK = "mainnet";
const PHRASE =
  "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
const OTHER_PHRASE =
  "legal winner thank year wave sausage worth useful legal winner thank yellow";

test.beforeAll(async () => {
  await init({
    module_or_path: fs.readFileSync(
      path.join(TESTS_DIR, "../assets/kaspa_bg.wasm"),
    ),
  });
});

const seedOf = (phrase: string) => new Mnemonic(phrase).toSeed();
const legacy = (phrase = PHRASE, index = 1) =>
  new LegacyHotWalletAccount(seedOf(phrase), index);
const addressesOf = (account: LegacyHotWalletAccount) =>
  account
    .getPublicKeys()
    .map((key) => new PublicKey(key).toAddress(NETWORK).toString());

/** An unsigned sweep of one UTXO per address in `from`, paying `to`. */
async function sweep(from: string[], to: string): Promise<Transaction> {
  const entries = from.map((address, i) => ({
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
    accountAddresses: [...from, to],
    changeAddress: to,
    networkId: NETWORK,
    virtualDaaScore: 1_000_000n,
  });
  return plan.transactions[0].transaction;
}
const signatures = (tx: Transaction) =>
  tx.inputs.map((input) => input.signatureScript ?? "");

test("inputs of keys 0 and 7 are each signed by their own key", async () => {
  const account = legacy();
  const own = addressesOf(account);
  const tx = await sweep([own[0], own[7], own[7]], own[0]);
  // key 0 alone, the ordinary path, leaves the other address's inputs unsigned
  const plain = await account.signTx(await sweep([own[0], own[7]], own[0]));
  expect(signatures(plain).filter(Boolean)).toHaveLength(1);

  // signTransaction verifies every signature before it returns (verify_sig)
  const signed = await account.signSelfSweep(tx, NETWORK);
  const scripts = signatures(signed);
  expect(scripts.filter(Boolean)).toHaveLength(3);
  expect(new Set(scripts).size).toBe(3);
});

test("the last of the 50 keys is found, and need not own the output", async () => {
  const account = legacy();
  const own = addressesOf(account);
  expect(own).toHaveLength(50);
  const signed = await account.signSelfSweep(
    await sweep([own[49], own[3]], own[0]),
    NETWORK,
  );
  expect(signatures(signed).filter(Boolean)).toHaveLength(2);
});

test.describe("refused before anything is signed", () => {
  const REFUSED = /^selfSweep: .*nothing was signed$/;
  const refuses = async (
    account: LegacyHotWalletAccount,
    tx: Transaction,
    text = REFUSED,
  ) => {
    await expect(account.signSelfSweep(tx, NETWORK)).rejects.toThrow(text);
    expect(signatures(tx).filter(Boolean)).toEqual([]);
  };

  test("an input of another wallet", async () => {
    const own = addressesOf(legacy());
    const foreign = addressesOf(legacy(OTHER_PHRASE))[0];
    await refuses(legacy(), await sweep([own[0], foreign], own[0]));
  });

  test("an input of the same phrase's next account", async () => {
    const own = addressesOf(legacy());
    const next = addressesOf(legacy(PHRASE, 2))[0];
    await refuses(legacy(), await sweep([own[0], next], own[0]));
  });

  test("an output to another wallet", async () => {
    const own = addressesOf(legacy());
    const foreign = addressesOf(legacy(OTHER_PHRASE))[0];
    await refuses(legacy(), await sweep([own[0], own[1]], foreign));
  });

  test("an own script under another version: anyone could spend that output", async () => {
    const own = addressesOf(legacy());
    const tx = await sweep([own[0], own[1]], own[0]);
    const json = JSON.parse(tx.serializeToSafeJSON());
    const script: string = json.outputs[0].scriptPublicKey;
    expect(script.slice(0, 4)).toBe("0000");
    json.outputs[0].scriptPublicKey = `0001${script.slice(4)}`;
    const Tx = tx.constructor as typeof Transaction;
    await refuses(legacy(), Tx.deserializeFromSafeJSON(JSON.stringify(json)));
  });

  test("no output: everything would go to the fee", async () => {
    const own = addressesOf(legacy());
    const tx = await sweep([own[0], own[1]], own[0]);
    tx.outputs = [];
    await refuses(legacy(), tx);
  });

  test("an input that does not name its UTXO", async () => {
    const own = addressesOf(legacy());
    const tx = await sweep([own[0], own[1]], own[0]);
    const bare = {
      inputs: [tx.inputs[0], { utxo: undefined }],
      outputs: tx.outputs,
    } as unknown as Transaction;
    await expect(legacy().signSelfSweep(bare, NETWORK)).rejects.toThrow(
      /does not name the UTXO/,
    );
    expect(signatures(tx).filter(Boolean)).toEqual([]);
  });

  test("a standard account has one key: a legacy address is not its own", async () => {
    const standard = new HotWalletAccount(seedOf(PHRASE), 1);
    const [own] = addressesOf(standard);
    const other = addressesOf(legacy())[0];
    await refuses(standard, await sweep([own, other], own));
    const signed = await standard.signSelfSweep(
      await sweep([own, own], own),
      NETWORK,
    );
    expect(signatures(signed).filter(Boolean)).toHaveLength(2);
  });
});

test.describe("the background handler", () => {
  // the real handler and account factories over a keyring of two wallets
  let handler: typeof import("@/lib/service/handlers/kaspa/kaspa-sign-transaction").kaspaSignTransactionHandler;
  test.beforeAll(async () => {
    const wallets = [
      { id: "phrase", type: "mnemonic", value: PHRASE },
      { id: "key", type: "privateKey", value: "11".repeat(32) },
    ];
    ({ handler } = await loadBundle<{ handler: typeof handler }>(
      "self-sweep-handler",
      [
        `export { kaspaSignTransactionHandler as handler } from "@/lib/service/handlers/kaspa/kaspa-sign-transaction";`,
      ],
      [
        {
          name: "stub-extension-service",
          setup(b) {
            b.onResolve(
              { filter: /service\/extension-service(\.ts)?$/ },
              () => ({
                path: "extension-service",
                namespace: "stub-service",
              }),
            );
            b.onLoad({ filter: /.*/, namespace: "stub-service" }, () => ({
              contents: `
                const keyring = {
                  isInitialized: async () => true,
                  isUnlocked: () => true,
                  getValue: async () => (${JSON.stringify(wallets)}),
                };
                export const ExtensionService = {
                  getInstance: () => ({ getKeyring: () => keyring }),
                };`,
            }));
          },
        },
      ],
    ));
  });

  const handle = async (
    tx: Transaction,
    extra: Partial<KaspaSignTransactionRequest>,
  ) => {
    let signedJson = "";
    await handler(
      {
        walletId: "phrase",
        accountIndex: 1,
        networkId: NETWORK,
        isLegacy: true,
        transactionJSON: tx.serializeToSafeJSON(),
        ...extra,
      } as Parameters<typeof handler>[0],
      (response) => (signedJson = response.signedTransactionJSON),
    );
    return JSON.parse(signedJson).inputs.map(
      (input: { signatureScript?: string }) => !!input.signatureScript,
    );
  };

  test("the flag signs both addresses; without it key 0 signs alone, as before", async () => {
    const own = addressesOf(legacy());
    const from = [own[0], own[7]];
    expect(
      await handle(await sweep(from, own[0]), { selfSweep: true }),
    ).toEqual([true, true]);
    for (const extra of [{}, { selfSweep: false }]) {
      const inputs = await handle(await sweep(from, own[0]), extra);
      expect(inputs.filter(Boolean)).toHaveLength(1);
    }
  });

  test("the flag with scripts is an error", async () => {
    const own = addressesOf(legacy());
    await expect(
      handle(await sweep([own[0], own[7]], own[0]), {
        selfSweep: true,
        scripts: [{ inputIndex: 0 }] as never,
      }),
    ).rejects.toThrow("selfSweep cannot be combined with scripts");
  });

  test("a private-key wallet does not take the flag", async () => {
    const own = addressesOf(legacy());
    await expect(
      handle(await sweep([own[0], own[7]], own[0]), {
        walletId: "key",
        selfSweep: true,
      }),
    ).rejects.toThrow("selfSweep is not supported for this wallet type");
  });
});
