import useKaspaHotWalletSigner from "@/hooks/wallet/useKaspaHotWalletSigner";
import useKaspaLedgerSigner from "@/hooks/wallet/useKaspaLedgerSigner";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import type { IWalletWithGetAddress } from "@/lib/wallet/wallet-interface";
import type { Transaction } from "@/wasm/core/kaspa";

export type CombineSigner = Pick<
  IWalletWithGetAddress,
  "signTx" | "getAddress"
> & {
  /** Signs inputs on several of the account's addresses. Not on a Ledger. */
  signSelfSweep?: (tx: Transaction) => Promise<Transaction>;
  /** The derivation the methods above sign with. */
  resolveIsLegacy: () => Promise<boolean>;
};

export function useCombineSigner(): {
  isLedger: boolean;
  /** undefined: a Ledger that is not connected, or no wallet yet. */
  signer?: CombineSigner;
} {
  const { wallet } = useWalletManager();
  const hotWalletSigner = useKaspaHotWalletSigner();
  const ledgerSigner = useKaspaLedgerSigner();
  const isLedger = wallet?.type === "ledger";
  return { isLedger, signer: isLedger ? ledgerSigner : hotWalletSigner };
}
