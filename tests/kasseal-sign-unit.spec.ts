import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import type { BuiltTx } from "@kassealhq/sdk";
import {
  P2PK_PLACEHOLDER_SIGSCRIPT,
  finalizeSigned,
} from "@kassealhq/sdk/node";
import init, { PrivateKey, Transaction } from "@/wasm/core/kaspa";
import { HotWalletPrivateKey } from "@/lib/wallet/account/hot-wallet-private-key";
import { signKassealTx, type KassealWallet } from "@/lib/kasseal/sign";

// signKassealTx on the captured mainnet orders, with the real hot-wallet
// signer (lib/wallet/sign-script.ts) and the SDK's own finalizeSigned as the
// judge of what comes back. Offline: no node, no API.
const here = path.dirname(fileURLToPath(import.meta.url));

// Throwaway key, unit tests only, never funded. The fixtures' funding coin
// pays the QA trader's key, which a test does not hold: finalizeSigned's
// `signer` option verifies every slot against this key instead, over the same
// SIGHASH_ALL digest of the same real transaction.
const TEST_KEY =
  "b7e151628aed2a6abf7158809cf4f3c762e7160f38b4da56a784d9045190cfef";

const PLACEHOLDER_HEX = Buffer.from(P2PK_PLACEHOLDER_SIGSCRIPT).toString("hex");

/** Bigints were written as { $n }: revived so the tx reads as the SDK handed it. */
const loadBuilt = (name: string): BuiltTx =>
  JSON.parse(
    fs.readFileSync(path.join(here, "fixtures", name), "utf8"),
    (_k, v) =>
      v && typeof v === "object" && typeof v.$n === "string" ? BigInt(v.$n) : v,
  ).built;

const scriptsOf = (txJson: string): string[] =>
  JSON.parse(txJson).inputs.map(
    (input: { signatureScript?: string }) => input.signatureScript ?? "",
  );

/** A build whose txJson inputs were rewritten by `edit`. */
const withInputs = (
  built: BuiltTx,
  edit: (inputs: { signatureScript: string }[]) => void,
): BuiltTx => {
  const tx = JSON.parse(built.txJson);
  edit(tx.inputs);
  return { ...built, txJson: JSON.stringify(tx) };
};

let xOnly = "";

/**
 * The popup's wallet, as close as a unit test gets: every signTx crosses a
 * SafeJSON round trip as it does to the background signer, then the real
 * HotWalletPrivateKey signs. `signTxCalls` records what it was asked.
 */
function hotWallet() {
  const signTxCalls: { inputIndex: number; signType?: string }[][] = [];
  const key = new HotWalletPrivateKey(new PrivateKey(TEST_KEY));
  const wallet: KassealWallet = {
    signInputDigest: (tx, index) => key.signInputDigest(tx, index),
    signTx: async (tx, scripts) => {
      signTxCalls.push(
        (scripts ?? []).map(({ inputIndex, signType }) => ({
          inputIndex,
          signType,
        })),
      );
      const across = Transaction.deserializeFromSafeJSON(
        tx.serializeToSafeJSON(),
      );
      const signed = await key.signTx(across, scripts);
      return Transaction.deserializeFromSafeJSON(signed.serializeToSafeJSON());
    },
  };
  return { wallet, signTxCalls };
}

test.beforeAll(async () => {
  await init({
    module_or_path: fs.readFileSync(path.join(here, "../assets/kaspa_bg.wasm")),
  });
  xOnly = new PrivateKey(TEST_KEY).toKeypair().xOnlyPublicKey as string;
});

const BUYS = [
  "kasseal-buy-KPEPE.real.json",
  "kasseal-buy-KPEPE-cell.real.json",
];

test.describe("what a Kasseal buy's funding input carries", () => {
  for (const name of BUYS) {
    test(`${name}: input 2 is the SDK's P2PK mass placeholder, nothing else`, () => {
      const built = loadBuilt(name);
      const tx = JSON.parse(built.txJson);
      expect(built.inputsToSign).toEqual([
        { index: 2, kind: "p2pk", sighashType: 1 },
      ]);
      const funding = tx.inputs[2];
      // Not a spent script: the coin's scriptPublicKey is a 34-byte P2PK.
      expect(funding.utxo.scriptPublicKey).toBe(
        `000020${"f34f02432e18a8a55fe19ffa061e2e07dca73ca21c8fb3223c697d37678e9cad"}ac`,
      );
      expect(funding.signatureScript).not.toContain(
        funding.utxo.scriptPublicKey.slice(4),
      );
      // Not a partial signature: OpData65 over 65 zero bytes, hashtype 0x00.
      expect(funding.signatureScript).toBe(`41${"00".repeat(65)}`);
      // It is, byte for byte, the builder's placeholder.
      expect(funding.signatureScript).toBe(PLACEHOLDER_HEX);
      // No covenant slot exists, so no splice can have touched it; the
      // 16456/8518-char scripts are the covenant inputs 0 and 1.
      expect(scriptsOf(built.txJson).map((s) => s.length)).toEqual([
        16456, 8518, 132,
      ]);
    });
  }

  test("the wallet is right to refuse it: signTx never overwrites a script", async () => {
    const built = loadBuilt("kasseal-buy-KPEPE.real.json");
    const key = new HotWalletPrivateKey(new PrivateKey(TEST_KEY));
    const tx = Transaction.deserializeFromSafeJSON(built.txJson);
    await expect(
      key.signTx(tx, [{ inputIndex: 2, signType: "All" }]),
    ).rejects.toThrow("signTx: input 2 already carries a signatureScript");
  });
});

test.describe("signKassealTx on real mainnet orders", () => {
  for (const name of BUYS) {
    test(`${name}: the buy signs, and the SDK's finalize accepts it`, async () => {
      const built = loadBuilt(name);
      const before = scriptsOf(built.txJson);
      const { wallet, signTxCalls } = hotWallet();

      const signed = await signKassealTx(wallet, built);

      // the wallet was asked for exactly the funding input
      expect(signTxCalls).toEqual([[{ inputIndex: 2, signType: "All" }]]);
      const after = scriptsOf(signed);
      // the covenant inputs come back byte-identical
      expect(after[0]).toBe(before[0]);
      expect(after[1]).toBe(before[1]);
      // the funding input holds a real SIGHASH_ALL P2PK signature, same size
      expect(after[2]).toMatch(/^41[0-9a-f]{128}01$/);
      expect(after[2]).not.toBe(PLACEHOLDER_HEX);
      // The SDK judges against the original build: txid, every unsigned
      // sigscript unchanged, sig form, Schnorr verification, and masses.
      const final = finalizeSigned(built, signed, { signer: xOnly });
      expect(final.txid).toBe(built.txid);
      expect(final.masses).toEqual(built.masses);
    });
  }

  test("a sell splices only the covenant slot and never calls signTx", async () => {
    const built = loadBuilt("kasseal-sell-KPEPE.real.json");
    expect(built.inputsToSign).toEqual([
      { index: 0, kind: "p2sh-leader", sighashType: 1, signatureOffset: 113 },
    ]);
    const before = scriptsOf(built.txJson);
    const { wallet, signTxCalls } = hotWallet();

    const signed = await signKassealTx(wallet, built);

    expect(signTxCalls).toEqual([]);
    const after = scriptsOf(signed);
    // the 65 signature bytes land at offset 113 and nowhere else
    const at = 113 * 2;
    const sig = 65 * 2;
    expect(before[0].slice(at, at + sig)).toBe("00".repeat(65));
    expect(after[0].slice(at, at + sig)).not.toBe("00".repeat(65));
    expect(after[0].slice(at + sig - 2, at + sig)).toBe("01");
    expect(after[0].slice(0, at)).toBe(before[0].slice(0, at));
    expect(after[0].slice(at + sig)).toBe(before[0].slice(at + sig));
    expect(after.slice(1)).toEqual(before.slice(1));
    const final = finalizeSigned(built, signed, { signer: xOnly });
    expect(final.txid).toBe(built.txid);
  });
});

test.describe("signKassealTx never clears what it cannot prove is a placeholder", () => {
  const SIGNED_LOOKING = `41${"ab".repeat(64)}01`;

  test("a funding input carrying a signature is refused, the wallet never asked", async () => {
    const built = withInputs(
      loadBuilt("kasseal-buy-KPEPE.real.json"),
      (inputs) => {
        inputs[2].signatureScript = SIGNED_LOOKING;
      },
    );
    const { wallet, signTxCalls } = hotWallet();
    await expect(signKassealTx(wallet, built)).rejects.toThrow(
      "input 2: P2PK input does not hold the builder placeholder",
    );
    expect(signTxCalls).toEqual([]);
  });

  test("a placeholder-sized script that is not all zero is refused too", async () => {
    const built = withInputs(
      loadBuilt("kasseal-buy-KPEPE.real.json"),
      (inputs) => {
        inputs[2].signatureScript = `41${"00".repeat(64)}01`;
      },
    );
    const { wallet, signTxCalls } = hotWallet();
    await expect(signKassealTx(wallet, built)).rejects.toThrow(
      "does not hold the builder placeholder",
    );
    expect(signTxCalls).toEqual([]);
  });

  test("an empty funding input is signed as is", async () => {
    const built = withInputs(
      loadBuilt("kasseal-buy-KPEPE.real.json"),
      (inputs) => {
        inputs[2].signatureScript = "";
      },
    );
    const { wallet } = hotWallet();
    const after = scriptsOf(await signKassealTx(wallet, built));
    expect(after[2]).toMatch(/^41[0-9a-f]{128}01$/);
  });

  test("a slot listed twice is refused before anything is signed", async () => {
    const real = loadBuilt("kasseal-buy-KPEPE.real.json");
    const built: BuiltTx = {
      ...real,
      inputsToSign: [
        ...real.inputsToSign,
        { index: 2, kind: "p2sh-leader", sighashType: 1, signatureOffset: 1 },
      ],
    };
    const { wallet, signTxCalls } = hotWallet();
    await expect(signKassealTx(wallet, built)).rejects.toThrow(
      "input 2 is listed twice",
    );
    expect(signTxCalls).toEqual([]);
  });

  test("a wallet answer that changes an input it was not asked to sign is refused", async () => {
    const built = loadBuilt("kasseal-buy-KPEPE.real.json");
    const { wallet } = hotWallet();
    const tampering: KassealWallet = {
      ...wallet,
      signTx: async (tx, scripts) => {
        const signed = await wallet.signTx(tx, scripts);
        const inputs = signed.inputs;
        inputs[1].signatureScript = (inputs[1].signatureScript ?? "").slice(2);
        signed.inputs = inputs;
        return signed;
      },
    };
    await expect(signKassealTx(tampering, built)).rejects.toThrow(
      "the wallet changed input 1, which it was not asked to sign",
    );
  });
});
