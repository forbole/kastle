import { bytesToHex, hexToBytes } from "viem";
import { P2PK_PLACEHOLDER_SIGSCRIPT } from "@kassealhq/sdk";
import type { BuiltTx } from "@kassealhq/sdk";
import { Transaction } from "@/wasm/core/kaspa";
import { IWallet } from "@/lib/wallet/wallet-interface.ts";

const SIG_LEN = 65;

/** All of IWallet that signKassealTx calls. */
export type KassealWallet = Pick<IWallet, "signInputDigest" | "signTx">;

/** Writes a 65-byte signature over the zero placeholder at `offset`. */
export function spliceAt(
  script: Uint8Array,
  offset: number,
  sig: Uint8Array,
): Uint8Array {
  if (sig.length !== SIG_LEN) throw new Error("signature must be 65 bytes");
  const at = script.subarray(offset, offset + SIG_LEN);
  if (at.length !== SIG_LEN || at.some((b) => b !== 0))
    throw new Error("no signature placeholder at signatureOffset");
  const out = script.slice();
  out.set(sig, offset);
  return out;
}

// The builder seats every P2PK funding input with `41 || 65 zero bytes` so
// the masses it prices are the signed size. The wallet's signTx never
// overwrites a signatureScript, so the seat is emptied first, as the SDK's
// own prepareSignRequest does, and only when it is exactly that placeholder.
const PLACEHOLDER_HEX = bytesToHex(P2PK_PLACEHOLDER_SIGSCRIPT).slice(2);

/**
 * Signs a Kasseal build with the wallet; returns signed SafeJSON for
 * `finalize`. Covenant (p2sh-*) slots get a raw SIGHASH_ALL digest signature
 * spliced at their offset, as KCC-20 seats do; p2pk funding goes through
 * signTx with explicit indexes so it never signs every owned input, after its
 * placeholder is lifted. Every input signTx was not asked to sign must come
 * back byte for byte as it went in.
 */
export async function signKassealTx(
  wallet: KassealWallet,
  built: BuiltTx,
): Promise<string> {
  const tx = Transaction.deserializeFromSafeJSON(built.txJson);
  // each tx.inputs access crosses the WASM boundary; read it once
  const original = tx.inputs.map((input) => input.signatureScript ?? "");
  const listed = new Set<number>();
  for (const { index } of built.inputsToSign) {
    if (!(Number.isInteger(index) && index >= 0 && index < original.length))
      throw new Error(`input ${index} does not exist`);
    if (listed.has(index)) throw new Error(`input ${index} is listed twice`);
    listed.add(index);
  }

  const patched = new Map<number, string>();
  const p2pk: number[] = [];
  for (const slot of built.inputsToSign) {
    if (slot.kind === "p2pk") {
      const script = original[slot.index];
      if (script !== "" && script !== PLACEHOLDER_HEX)
        throw new Error(
          `input ${slot.index}: P2PK input does not hold the builder placeholder`,
        );
      patched.set(slot.index, "");
      p2pk.push(slot.index);
      continue;
    }
    if (slot.signatureOffset === undefined)
      throw new Error(`input ${slot.index} has no signature offset`);
    const sig = await wallet.signInputDigest(tx, slot.index);
    const script = hexToBytes(`0x${original[slot.index]}`);
    patched.set(
      slot.index,
      bytesToHex(spliceAt(script, slot.signatureOffset, sig)).slice(2),
    );
  }
  const inputs = tx.inputs;
  for (const [index, hex] of patched) inputs[index].signatureScript = hex;
  tx.inputs = inputs;
  if (p2pk.length === 0) return tx.serializeToSafeJSON();

  const signed = await wallet.signTx(
    tx,
    p2pk.map((inputIndex) => ({ inputIndex, signType: "All" })),
  );
  const answer = signed.inputs;
  if (answer.length !== original.length)
    throw new Error("the wallet changed the input count");
  original.forEach((script, i) => {
    const sent = patched.get(i) ?? script;
    const back = answer[i].signatureScript ?? "";
    if (p2pk.includes(i)) {
      if (back === "") throw new Error(`the wallet did not sign input ${i}`);
    } else if (back !== sent) {
      throw new Error(
        `the wallet changed input ${i}, which it was not asked to sign`,
      );
    }
  });
  return signed.serializeToSafeJSON();
}
