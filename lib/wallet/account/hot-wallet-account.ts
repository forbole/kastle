import {
  payToAddressScript,
  PublicKey,
  type ScriptPublicKey,
  signMessage,
  signTransaction,
  Transaction,
  XPrv,
} from "@/wasm/core/kaspa";

import { IWallet, ScriptOption } from "@/lib/wallet/wallet-interface.ts";
import {
  signInputDigest,
  signTxWithScriptOptions,
} from "@/lib/wallet/sign-script.ts";
import { withOwned } from "@/lib/wallet/wasm-lifecycle.ts";

// The version is part of the lock: the node lets anyone spend an output whose
// script version it does not know, whatever the script says.
const lockKey = ({ version, script }: ScriptPublicKey) =>
  `${version}:${script.toLowerCase()}`;

export class LegacyHotWalletAccount implements IWallet {
  private readonly MAX_DERIVATION_INDEXES = 50;

  constructor(
    protected readonly seed: string,
    protected readonly accountIndex: number,
  ) {}

  public getPrivateKeyString() {
    // getPrivateKey hands ownership to us, and `.privateKey` is a plain JS
    // string, so nothing WASM-side outlives this call
    return withOwned(
      (own) => own(own(this.getPrivateKey()).toKeypair()).privateKey,
    );
  }

  public getPublicKeys() {
    return withOwned((own) => {
      const xprv = own(new XPrv(this.seed));
      const publicKeys: string[] = [];

      for (const path of this.keyPaths()) {
        // free per iteration: one scope around the whole loop would hold 150
        // live WASM objects at peak
        publicKeys.push(
          withOwned((ownIndex) => {
            const derived = ownIndex(xprv.derivePath(path));
            const privateKey = ownIndex(derived.toPrivateKey());

            return ownIndex(privateKey.toPublicKey()).toString();
          }),
        );
      }

      return publicKeys;
    });
  }

  // NOTE: This method does not support signing with multiple keys
  async signTx(tx: Transaction, scripts?: ScriptOption[]) {
    return signTxWithScriptOptions(tx, scripts, this.getPrivateKeyString());
  }

  /** Derivation path of every key of this account. */
  protected keyPaths(): string[] {
    return Array.from(
      { length: this.MAX_DERIVATION_INDEXES },
      (_, index) => `m/44'/111111'/${this.accountIndex}'/0/${index}`,
    );
  }

  /**
   * Signs a transaction that only moves this account's KAS to itself: each
   * input with the key that owns it, which need not be key 0. Refuses, before
   * signing anything, unless every input and every output is locked to one of
   * the account's own keys.
   */
  async signSelfSweep(
    tx: Transaction,
    networkId: string,
  ): Promise<Transaction> {
    const refuse = (reason: string) =>
      new Error(`selfSweep: ${reason}; nothing was signed`);
    const inputLocks = new Set(
      tx.inputs.map(({ utxo }) => {
        if (!utxo) throw refuse("an input does not name the UTXO it spends");
        return lockKey(utxo.scriptPublicKey);
      }),
    );
    const outputs = tx.outputs;
    if (inputLocks.size === 0 || outputs.length === 0) {
      throw refuse("a transaction needs an input and an output");
    }
    const unmatched = new Set([
      ...inputLocks,
      ...outputs.map((output) => lockKey(output.scriptPublicKey)),
    ]);
    const keys = withOwned((own) => {
      const xprv = own(new XPrv(this.seed));
      const found: string[] = [];
      for (const path of this.keyPaths()) {
        if (unmatched.size === 0) break;
        // freed per key, as in getPublicKeys
        const key = withOwned((ownKey) => {
          const privateKey = ownKey(
            ownKey(xprv.derivePath(path)).toPrivateKey(),
          );
          const address = ownKey(
            ownKey(privateKey.toPublicKey()).toAddress(networkId),
          ).toString();
          const lock = lockKey(ownKey(payToAddressScript(address)));
          if (!unmatched.delete(lock) || !inputLocks.has(lock)) return;
          return ownKey(privateKey.toKeypair()).privateKey;
        });
        if (key) found.push(key);
      }
      return found;
    });
    if (unmatched.size > 0) {
      throw refuse("an input or output is not locked to this account's keys");
    }
    return signTransaction(tx, keys, true);
  }

  async signInputDigest(tx: Transaction, inputIndex: number) {
    return signInputDigest(tx, inputIndex, this.getPrivateKeyString());
  }

  getPublicKey(): PublicKey {
    // the PublicKey is returned, so it belongs to the caller — only the
    // PrivateKey is ours to free
    return withOwned((own) => own(this.getPrivateKey()).toPublicKey());
  }

  signMessage(message: string): string {
    // signMessage borrows the PrivateKey — it does not null the pointer — so
    // getPrivateKey's ownership stays with us and withOwned frees it. Passing
    // the object avoids materialising the key as a hex string.
    return withOwned((own) =>
      signMessage({ message, privateKey: own(this.getPrivateKey()) }),
    );
  }

  protected getPrivateKey() {
    // the PrivateKey is returned to the caller, who owns it; the XPrv and the
    // intermediate derivation are ours
    return withOwned((own) =>
      own(
        own(new XPrv(this.seed)).derivePath(
          `m/44'/111111'/${this.accountIndex}'/0/0`,
        ),
      ).toPrivateKey(),
    );
  }
}

export class HotWalletAccount extends LegacyHotWalletAccount {
  constructor(seed: string, accountIndex: number) {
    super(seed, accountIndex);
  }

  protected override keyPaths(): string[] {
    return [`m/44'/111111'/0'/0/${this.accountIndex}`];
  }

  override getPublicKeys() {
    return withOwned((own) => {
      const derived = own(
        own(new XPrv(this.seed)).derivePath(
          `m/44'/111111'/0'/0/${this.accountIndex}`,
        ),
      );
      const privateKey = own(derived.toPrivateKey());

      return [own(privateKey.toPublicKey()).toString()];
    });
  }

  override getPrivateKey() {
    // as above: the returned PrivateKey is the caller's
    return withOwned((own) =>
      own(
        own(new XPrv(this.seed)).derivePath(
          `m/44'/111111'/0'/0/${this.accountIndex}`,
        ),
      ).toPrivateKey(),
    );
  }
}
