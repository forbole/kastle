import { ExtensionService, Message } from "@/lib/service/extension-service.ts";
import { getSigner } from "./utils";
import { ScriptOption } from "@/lib/wallet/wallet-interface";
import { deserializeTransaction } from "@/lib/kaspa-compat";
import { LegacyHotWalletAccount } from "@/lib/wallet/account/hot-wallet-account";
import type { Transaction } from "@/wasm/core/kaspa";

export type KaspaSignTransactionRequest = {
  walletId: string;
  accountIndex: number;
  networkId: string;
  transactionJSON: string; // Serialized transaction data
  scripts?: ScriptOption[]; // Optional scripts for the transaction
  isLegacy: boolean; // Required to ensure correct signing
  // Sign every input with the account key that owns it. Refused unless every
  // input and every output is locked to this account's keys.
  selfSweep?: boolean;
};

export type KaspaSignTransactionResponse = {
  signedTransactionJSON: string; // Serialized signed transaction data
};

export async function kaspaSignTransactionHandler(
  {
    walletId,
    accountIndex,
    transactionJSON,
    scripts,
    isLegacy,
    networkId,
    selfSweep,
  }: Message<KaspaSignTransactionRequest>,
  sendResponse: (response: KaspaSignTransactionResponse) => void,
) {
  const extensionService = ExtensionService.getInstance();
  const keyring = extensionService.getKeyring();

  const isInitialized = await keyring.isInitialized();
  const isUnlocked = keyring.isUnlocked();

  if (!isInitialized || !isUnlocked) {
    throw new Error("Keyring not initialized or locked");
  }

  const transaction = deserializeTransaction(transactionJSON);

  const signer = await getSigner(walletId, accountIndex, isLegacy);
  let signedTransaction: Transaction;
  if (selfSweep) {
    if (scripts?.length) {
      throw new Error("selfSweep cannot be combined with scripts");
    }
    if (!(signer instanceof LegacyHotWalletAccount)) {
      throw new Error("selfSweep is not supported for this wallet type");
    }
    signedTransaction = await signer.signSelfSweep(transaction, networkId);
  } else {
    signedTransaction = await signer.signTx(transaction, scripts);
  }
  sendResponse({
    signedTransactionJSON: signedTransaction.serializeToSafeJSON(),
  });
}
